use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token, Address, Env,
};

use crate::{
    types::{VaultError, DAY_IN_LEDGERS, PRICE_SCALE},
    BovedaVaultContract, BovedaVaultContractClient,
};

const XLM: i128 = 10_000_000;

fn setup_vault<'a>(
    env: &'a Env,
) -> (
    BovedaVaultContractClient<'a>,
    Address,
    Address,
    token::Client<'a>,
    token::StellarAssetClient<'a>,
) {
    env.mock_all_auths();
    let admin = Address::generate(env);
    let token_admin = Address::generate(env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let token_client = token::Client::new(env, &token_id);
    let sac = token::StellarAssetClient::new(env, &token_id);

    let vault_id = env.register(BovedaVaultContract, (&admin, &token_id));
    let client = BovedaVaultContractClient::new(env, &vault_id);

    (client, vault_id, admin, token_client, sac)
}

#[test]
fn test_exact_prompt_example_deposit_100_accrue_5_becomes_105() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // 1. Deposit 100 -> receive 100 shares at price 1.00
    assert_eq!(vault.price_per_share(), PRICE_SCALE);
    let shares = vault.deposit(&alice, &(100 * XLM));
    assert_eq!(shares, 100 * XLM);
    assert_eq!(vault.shares_of(&alice), 100 * XLM);
    assert_eq!(vault.price_per_share(), 10_000_000); // 1.0000000

    // 2. Admin calls accrue(5) -> price rises to 1.05 and position value is 105
    let new_pps = vault.accrue(&(5 * XLM));
    assert_eq!(new_pps, 10_500_000); // 1.0500000
    assert_eq!(vault.price_per_share(), 10_500_000);
    assert_eq!(vault.convert_to_assets(&shares), 105 * XLM);

    let state = vault.get_vault_state();
    assert_eq!(state.total_assets, 105 * XLM);
    assert_eq!(state.total_shares, 100 * XLM);
    assert_eq!(state.total_yield_accrued, 5 * XLM);
    assert_eq!(state.accrue_count, 1);
    assert_eq!(state.estimated_apy_bps, 6_000); // +5% * 12 monthly cycles = 60.00%

    // 3. Alice withdraws all 100 shares and receives 105 real XLM back!
    let withdrawn = vault.withdraw(&alice, &shares);
    assert_eq!(withdrawn, 105 * XLM);
    assert_eq!(token.balance(&alice), 105 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(vault.shares_of(&alice), 0);
}

#[test]
fn test_multi_depositor_share_pricing_fairness_and_solvency() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(105 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // Alice deposits 100 at 1.00 -> 100 shares
    assert_eq!(vault.deposit(&alice, &(100 * XLM)), 100 * XLM);

    // Admin accrues 5 -> price = 1.05
    vault.accrue(&(5 * XLM));
    assert_eq!(vault.price_per_share(), 10_500_000);

    // Bob deposits 105 at 1.05 -> receives exactly 100 shares (same ownership as Alice!)
    let bob_shares = vault.deposit(&bob, &(105 * XLM));
    assert_eq!(bob_shares, 100 * XLM);

    // Admin accrues 10 more -> split 50/50 -> each owns 110 XLM
    let pps2 = vault.accrue(&(10 * XLM));
    assert_eq!(pps2, 11_000_000); // 1.1000000
    assert_eq!(vault.convert_to_assets(&vault.shares_of(&alice)), 110 * XLM);
    assert_eq!(vault.convert_to_assets(&vault.shares_of(&bob)), 110 * XLM);
    assert_eq!(token.balance(&vault_id), 220 * XLM);

    // Both withdraw cleanly -> vault empties to 0 with exact accounting
    assert_eq!(vault.withdraw(&alice, &(100 * XLM)), 110 * XLM);
    assert_eq!(vault.withdraw(&bob, &(100 * XLM)), 110 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_vault_error_cases_and_pause_guardrails() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // Invalid amounts
    assert_eq!(vault.try_deposit(&alice, &0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_deposit(&alice, &-5), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_accrue(&0), Err(Ok(VaultError::InvalidAmount)));

    // Accrue on empty vault fails with NoActiveShares
    assert_eq!(vault.try_accrue(&(5 * XLM)), Err(Ok(VaultError::NoActiveShares)));

    // Deposit works, then withdrawing more shares than owned fails
    let shares = vault.deposit(&alice, &(50 * XLM));
    assert_eq!(
        vault.try_withdraw(&alice, &(shares + 1)),
        Err(Ok(VaultError::InsufficientShares))
    );

    // Pausing blocks new deposits while still allowing existing users to withdraw!
    vault.set_paused(&true);
    assert_eq!(
        vault.try_deposit(&alice, &(10 * XLM)),
        Err(Ok(VaultError::VaultPaused))
    );
    assert_eq!(vault.withdraw(&alice, &shares), 50 * XLM);
}

#[test]
#[should_panic]
fn test_accrue_rejects_unauthorized_non_admin() {
    let env = Env::default();
    // Do NOT mock all auths here — verify real admin.require_auth() protection!
    let admin = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let vault_id = env.register(BovedaVaultContract, (&admin, &token_id));
    let vault = BovedaVaultContractClient::new(&env, &vault_id);

    // Calling accrue without admin authorization must panic with HostError(Auth)
    vault.accrue(&(5 * XLM));
}

#[test]
fn test_apy_switches_to_calendar_annualization_after_one_day() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));

    vault.deposit(&alice, &(100 * XLM));

    // Advance 30 days (~518,400 ledgers) and accrue 1 XLM (+1.00% in 30 days ≈ 12.16% APY)
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 30 * DAY_IN_LEDGERS);
    vault.accrue(&XLM);

    let state = vault.get_vault_state();
    // 100 bps * 365 / 30 = 1216 bps (12.16% APY)
    assert_eq!(state.estimated_apy_bps, 1216);
}
