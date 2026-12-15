use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, Events as _},
    token, Address, Env,
};

use boveda_vault::{BovedaVaultContract, BovedaVaultContractClient};

use crate::{BovedaInvestorContract, BovedaInvestorContractClient, InvestorError};

const XLM: i128 = 10_000_000;

/// Dummy contract that intentionally does NOT implement `VaultInterface`
/// so tests can verify `InvestorError::VaultReadFailed`, `VaultDepositFailed`,
/// and `VaultWithdrawFailed` via Soroban `try_*` cross-contract calls.
#[contract]
struct IncompatibleVaultContract;

#[contractimpl]
impl IncompatibleVaultContract {
    pub fn ping(_env: Env) -> u32 {
        42
    }
}

fn setup_ecosystem<'a>(
    env: &'a Env,
) -> (
    BovedaVaultContractClient<'a>,
    Address,
    BovedaInvestorContractClient<'a>,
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
    let vault = BovedaVaultContractClient::new(env, &vault_id);

    let investor_id = env.register(BovedaInvestorContract, (&vault_id, &token_id));
    let investor = BovedaInvestorContractClient::new(env, &investor_id);

    (vault, vault_id, investor, investor_id, admin, token_client, sac)
}

#[test]
fn test_initial_investor_getters_and_empty_user_position() {
    let env = Env::default();
    let (_vault, vault_id, investor, _investor_id, _admin, _token, _sac) = setup_ecosystem(&env);
    let newcomer = Address::generate(&env);

    assert_eq!(investor.get_vault(), vault_id);
    assert_eq!(investor.get_investor_count(), 0);

    let pos = investor.get_position(&newcomer);
    assert_eq!(pos.user, newcomer);
    assert_eq!(pos.vault, vault_id);
    assert_eq!(pos.shares, 0);
    assert_eq!(pos.total_deposited, 0);
    assert_eq!(pos.total_withdrawn, 0);
    assert_eq!(pos.current_value, 0);
    assert_eq!(pos.profit, 0);
    assert_eq!(pos.price_per_share, 10_000_000);
    assert_eq!(pos.estimated_apy_bps, 0);
    assert_eq!(pos.investor_vault_shares, 0);
    assert!(!pos.vault_paused);
}

#[test]
fn test_invest_accrue_position_grows_and_withdraw_with_profit() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    let shares = investor.invest(&user, &(100 * XLM));
    assert_eq!(shares, 100 * XLM);
    assert_eq!(investor.get_investor_count(), 1);
    assert_eq!(token.balance(&investor_id), 0);

    let pos_before = investor.get_position(&user);
    assert_eq!(pos_before.shares, 100 * XLM);
    assert_eq!(pos_before.current_value, 100 * XLM);
    assert_eq!(pos_before.profit, 0);
    assert_eq!(pos_before.price_per_share, 10_000_000);
    assert_eq!(pos_before.estimated_apy_bps, 0);

    vault.accrue(&(5 * XLM));

    let pos_after = investor.get_position(&user);
    assert_eq!(pos_after.shares, 100 * XLM);
    assert_eq!(pos_after.price_per_share, 10_500_000);
    assert_eq!(pos_after.current_value, 105 * XLM);
    assert_eq!(pos_after.profit, 5 * XLM);
    assert_eq!(pos_after.estimated_apy_bps, 6_000);
    assert_eq!(pos_after.investor_vault_shares, 100 * XLM);
    assert_eq!(pos_after.vault_total_assets, 105 * XLM);

    let first_out = investor.withdraw(&user, &(50 * XLM));
    assert_eq!(first_out, 52_500_000 * 10);
    let second_out = investor.withdraw(&user, &(50 * XLM));
    assert_eq!(second_out, 52_500_000 * 10);

    assert_eq!(token.balance(&user), 105 * XLM);
    assert_eq!(token.balance(&investor_id), 0);
    assert_eq!(token.balance(&vault_id), 0);

    let pos_final = investor.get_position(&user);
    assert_eq!(pos_final.shares, 0);
    assert_eq!(pos_final.current_value, 0);
    assert_eq!(pos_final.total_withdrawn, 105 * XLM);
    assert_eq!(pos_final.profit, 5 * XLM);
}

#[test]
fn test_cross_contract_try_error_handling_when_vault_paused_or_invalid() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, _admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));

    assert_eq!(
        investor.try_invest(&user, &0),
        Err(Ok(InvestorError::InvalidAmount))
    );
    assert_eq!(
        investor.try_invest(&user, &-10),
        Err(Ok(InvestorError::InvalidAmount))
    );

    vault.set_paused(&true);
    assert_eq!(
        investor.try_invest(&user, &(50 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    assert_eq!(
        token.balance(&user),
        100 * XLM,
        "Atomic rollback must preserve user balance when cross-contract deposit fails"
    );
    assert_eq!(token.balance(&investor_id), 0);

    vault.set_paused(&false);
    let shares = investor.invest(&user, &(40 * XLM));
    assert_eq!(
        investor.try_withdraw(&user, &(shares + 1)),
        Err(Ok(InvestorError::InsufficientPosition))
    );
    assert_eq!(
        investor.try_withdraw(&user, &0),
        Err(Ok(InvestorError::InvalidAmount))
    );
    assert_eq!(
        investor.try_withdraw(&user, &-5),
        Err(Ok(InvestorError::InvalidAmount))
    );
}

#[test]
fn test_withdraw_succeeds_even_when_vault_is_paused() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(120 * XLM));
    sac.mint(&admin, &(10 * XLM));

    let shares = investor.invest(&user, &(100 * XLM));
    vault.accrue(&(10 * XLM)); // 1.10
    vault.set_paused(&true);

    // Position report surfaces vault_paused = true
    let pos = investor.get_position(&user);
    assert!(pos.vault_paused);
    assert_eq!(pos.current_value, 110 * XLM);

    // Deposits fail cleanly via try_deposit and roll back atomically (user keeps 20 XLM)
    assert_eq!(
        investor.try_invest(&user, &(10 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    assert_eq!(token.balance(&user), 20 * XLM);

    // Withdrawals MUST remain open during pause so users are never locked in
    let out = investor.withdraw(&user, &shares);
    assert_eq!(out, 110 * XLM);
    assert_eq!(token.balance(&user), 130 * XLM);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_dust_invest_triggers_try_deposit_error_and_atomic_rollback() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let dust_user = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&dust_user, &5);
    sac.mint(&admin, &(100 * XLM));

    investor.invest(&alice, &(100 * XLM));
    vault.accrue(&(100 * XLM)); // price = 2.00

    // 1 stroop at 2.00 XLM/share mints 0 shares in Vault -> Investor catches VaultDepositFailed
    assert_eq!(
        investor.try_invest(&dust_user, &1),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    // Atomic rollback restores dust_user's 5 stroops and leaves investor balance at 0
    assert_eq!(token.balance(&dust_user), 5);
    assert_eq!(token.balance(&investor_id), 0);
    assert_eq!(investor.get_investor_count(), 1);
}

#[test]
fn test_incompatible_vault_triggers_vault_read_and_deposit_failed() {
    let env = Env::default();
    env.mock_all_auths();

    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let token = token::Client::new(&env, &token_id);
    let sac = token::StellarAssetClient::new(&env, &token_id);

    let broken_vault_id = env.register(IncompatibleVaultContract, ());
    let investor_id = env.register(BovedaInvestorContract, (&broken_vault_id, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    sac.mint(&user, &(50 * XLM));

    // get_position catches cross-contract failure cleanly via try_get_vault_state
    assert_eq!(
        investor.try_get_position(&user),
        Err(Ok(InvestorError::VaultReadFailed))
    );

    // invest catches cross-contract failure cleanly via try_deposit and rolls back user tokens
    assert_eq!(
        investor.try_invest(&user, &(25 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    assert_eq!(token.balance(&user), 50 * XLM);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_repeat_deposits_do_not_double_count_investor_and_track_cumulative_profit() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(210 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // Deposit 1: 100 XLM at 1.00 -> 100 shares
    assert_eq!(investor.invest(&alice, &(100 * XLM)), 100 * XLM);
    assert_eq!(investor.get_investor_count(), 1);

    // Accrue +5 XLM -> price = 1.05
    vault.accrue(&(5 * XLM));

    // Deposit 2: 105 XLM at 1.05 -> 100 more shares (still 1 unique investor!)
    assert_eq!(investor.invest(&alice, &(105 * XLM)), 100 * XLM);
    assert_eq!(investor.get_investor_count(), 1);
    assert_eq!(token.balance(&investor_id), 0);

    // Accrue +20 XLM -> 230 XLM / 200 shares = 1.15
    vault.accrue(&(20 * XLM));

    let pos = investor.get_position(&alice);
    assert_eq!(pos.shares, 200 * XLM);
    assert_eq!(pos.total_deposited, 205 * XLM);
    assert_eq!(pos.current_value, 230 * XLM);
    assert_eq!(pos.profit, 25 * XLM); // +5 + +20

    // Full withdrawal -> 230 XLM back (started with 210, left 5 uninvested -> 235 total)
    assert_eq!(investor.withdraw(&alice, &(200 * XLM)), 230 * XLM);
    assert_eq!(token.balance(&alice), 235 * XLM);
}

#[test]
fn test_full_exit_and_reentry_preserves_historical_profit_accounting() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(30 * XLM));

    // Cycle 1: invest 100, accrue +10, withdraw all 110
    let s1 = investor.invest(&alice, &(100 * XLM));
    vault.accrue(&(10 * XLM));
    assert_eq!(investor.withdraw(&alice, &s1), 110 * XLM);

    let mid = investor.get_position(&alice);
    assert_eq!(mid.shares, 0);
    assert_eq!(mid.profit, 10 * XLM);

    // Cycle 2: reinvest 110 into empty vault -> 110 shares at 1.00, accrue +11 -> 121 XLM
    let s2 = investor.invest(&alice, &(110 * XLM));
    assert_eq!(s2, 110 * XLM);
    assert_eq!(investor.get_investor_count(), 1);
    vault.accrue(&(11 * XLM));

    let pos = investor.get_position(&alice);
    assert_eq!(pos.total_deposited, 210 * XLM);
    assert_eq!(pos.total_withdrawn, 110 * XLM);
    assert_eq!(pos.current_value, 121 * XLM);
    assert_eq!(pos.profit, 21 * XLM); // 10 from cycle 1 + 11 from cycle 2
}

#[test]
fn test_two_investors_share_yield_proportionally_via_investor_contract() {
    let env = Env::default();
    let (vault, vault_id, investor, _investor_id, admin, token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(200 * XLM));
    sac.mint(&admin, &(30 * XLM));

    investor.invest(&alice, &(100 * XLM));
    investor.invest(&bob, &(200 * XLM));
    assert_eq!(investor.get_investor_count(), 2);

    vault.accrue(&(30 * XLM));

    let pos_alice = investor.get_position(&alice);
    let pos_bob = investor.get_position(&bob);
    assert_eq!(pos_alice.current_value, 110 * XLM);
    assert_eq!(pos_alice.profit, 10 * XLM);
    assert_eq!(pos_bob.current_value, 220 * XLM);
    assert_eq!(pos_bob.profit, 20 * XLM);
    assert_eq!(token.balance(&vault_id), 330 * XLM);
}

#[test]
fn test_mixed_direct_vault_and_investor_depositors_coexist_fairly() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let direct_user = Address::generate(&env);
    let inv_alice = Address::generate(&env);
    let inv_bob = Address::generate(&env);

    sac.mint(&direct_user, &(100 * XLM));
    sac.mint(&inv_alice, &(100 * XLM));
    sac.mint(&inv_bob, &(200 * XLM));
    sac.mint(&admin, &(40 * XLM));

    // Direct user deposits 100 into Vault; Alice (100) and Bob (200) go through Investor
    vault.deposit(&direct_user, &(100 * XLM));
    investor.invest(&inv_alice, &(100 * XLM));
    investor.invest(&inv_bob, &(200 * XLM));

    assert_eq!(investor.get_investor_count(), 2);
    assert_eq!(vault.shares_of(&direct_user), 100 * XLM);
    assert_eq!(vault.shares_of(&investor_id), 300 * XLM);

    // Accrue +40 XLM across 400 XLM TVL (+10% -> 1.1000)
    vault.accrue(&(40 * XLM));

    let pa = investor.get_position(&inv_alice);
    let pb = investor.get_position(&inv_bob);
    assert_eq!(pa.vault_total_shares, 400 * XLM);
    assert_eq!(pa.investor_vault_shares, 300 * XLM);
    assert_eq!(pa.current_value, 110 * XLM);
    assert_eq!(pb.current_value, 220 * XLM);

    // All three exit cleanly -> vault and investor balances both return to 0
    assert_eq!(investor.withdraw(&inv_alice, &(100 * XLM)), 110 * XLM);
    assert_eq!(vault.withdraw(&direct_user, &(100 * XLM)), 110 * XLM);
    assert_eq!(investor.withdraw(&inv_bob, &(200 * XLM)), 220 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
#[should_panic]
fn test_invest_rejects_missing_user_auth() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let vault_id = env.register(BovedaVaultContract, (&admin, &token_id));
    let investor_id = env.register(BovedaInvestorContract, (&vault_id, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    investor.invest(&user, &(10 * XLM));
}

#[test]
#[should_panic]
fn test_withdraw_rejects_missing_user_auth() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let vault_id = env.register(BovedaVaultContract, (&admin, &token_id));
    let investor_id = env.register(BovedaInvestorContract, (&vault_id, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    investor.withdraw(&user, &(10 * XLM));
}

#[test]
fn test_investor_publishes_invested_and_redeemed_events() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(50 * XLM));
    sac.mint(&admin, &(5 * XLM));

    let shares = investor.invest(&user, &(50 * XLM));
    assert_eq!(
        env.events().all().filter_by_contract(&investor_id).events().len(),
        1,
        "invest must publish 1 Invested event from investor contract"
    );
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "invest must trigger 1 Deposited event from vault contract"
    );

    vault.accrue(&(5 * XLM));
    investor.withdraw(&user, &shares);
    assert_eq!(
        env.events().all().filter_by_contract(&investor_id).events().len(),
        1,
        "withdraw must publish 1 Redeemed event from investor contract"
    );
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "withdraw must trigger 1 Withdrawn event from vault contract"
    );
}

#[test]
fn test_three_investors_staggered_entries_and_partial_exits() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);
    let carol = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(105 * XLM));
    sac.mint(&carol, &(110 * XLM));
    sac.mint(&admin, &(45 * XLM));

    // Alice enters at 1.00 -> 100 shares
    let sa = investor.invest(&alice, &(100 * XLM));
    // Accrue +5 -> 1.05
    vault.accrue(&(5 * XLM));
    // Bob enters at 1.05 with 105 -> 100 shares
    let sb = investor.invest(&bob, &(105 * XLM));
    assert_eq!(sb, 100 * XLM);
    // Accrue +10 -> 220 / 200 = 1.10
    vault.accrue(&(10 * XLM));
    // Carol enters at 1.10 with 110 -> 100 shares
    let sc = investor.invest(&carol, &(110 * XLM));
    assert_eq!(sc, 100 * XLM);
    // Accrue +30 -> 360 / 300 = 1.20
    vault.accrue(&(30 * XLM));

    // Partial withdrawals then full exit
    assert_eq!(investor.withdraw(&alice, &(sa / 2)), 60 * XLM);
    assert_eq!(investor.withdraw(&bob, &(sb / 4)), 30 * XLM);
    assert_eq!(investor.withdraw(&carol, &sc), 120 * XLM);
    assert_eq!(investor.withdraw(&alice, &(sa / 2)), 60 * XLM);
    assert_eq!(investor.withdraw(&bob, &(sb - sb / 4)), 90 * XLM);

    assert_eq!(token.balance(&alice), 120 * XLM);
    assert_eq!(token.balance(&bob), 120 * XLM);
    assert_eq!(token.balance(&carol), 120 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
    assert_eq!(investor.get_investor_count(), 3);
}
