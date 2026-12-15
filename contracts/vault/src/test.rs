use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _},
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

fn setup_vault_no_auth_mock<'a>(
    env: &'a Env,
) -> (BovedaVaultContractClient<'a>, Address, Address, Address) {
    let admin = Address::generate(env);
    let token_admin = Address::generate(env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let vault_id = env.register(BovedaVaultContract, (&admin, &token_id));
    let client = BovedaVaultContractClient::new(env, &vault_id);
    (client, vault_id, admin, token_id)
}

#[test]
fn test_initial_vault_state_defaults() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, _sac) = setup_vault(&env);
    let stranger = Address::generate(&env);

    let state = vault.get_vault_state();
    assert_eq!(state.admin, admin);
    assert_eq!(state.total_assets, 0);
    assert_eq!(state.total_shares, 0);
    assert_eq!(state.price_per_share, PRICE_SCALE);
    assert_eq!(state.total_yield_accrued, 0);
    assert_eq!(state.accrue_count, 0);
    assert_eq!(state.estimated_apy_bps, 0);
    assert!(!state.paused);
    assert_eq!(state.last_accrue_ledger, 0);
    assert_eq!(vault.shares_of(&stranger), 0);
    assert_eq!(vault.convert_to_assets(&(100 * XLM)), 0);
    assert_eq!(vault.convert_to_assets(&0), 0);
    assert_eq!(vault.convert_to_assets(&-5), 0);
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

    assert_eq!(vault.deposit(&alice, &(100 * XLM)), 100 * XLM);

    vault.accrue(&(5 * XLM));
    assert_eq!(vault.price_per_share(), 10_500_000);

    // Bob deposits 105 at 1.05 -> receives exactly 100 shares (same ownership as Alice!)
    let bob_shares = vault.deposit(&bob, &(105 * XLM));
    assert_eq!(bob_shares, 100 * XLM);

    // Admin accrues 10 more -> split 50/50 -> each owns 110 XLM
    let pps2 = vault.accrue(&(10 * XLM));
    assert_eq!(pps2, 11_000_000);
    assert_eq!(vault.convert_to_assets(&vault.shares_of(&alice)), 110 * XLM);
    assert_eq!(vault.convert_to_assets(&vault.shares_of(&bob)), 110 * XLM);
    assert_eq!(token.balance(&vault_id), 220 * XLM);

    assert_eq!(vault.withdraw(&alice, &(100 * XLM)), 110 * XLM);
    assert_eq!(vault.withdraw(&bob, &(100 * XLM)), 110 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_multiple_consecutive_accrues_compound_price_per_share() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    let shares = vault.deposit(&alice, &(100 * XLM));
    assert_eq!(vault.accrue(&(5 * XLM)), 10_500_000);
    assert_eq!(vault.accrue(&(5 * XLM)), 11_000_000);
    assert_eq!(vault.accrue(&(15 * XLM)), 12_500_000);

    let state = vault.get_vault_state();
    assert_eq!(state.accrue_count, 3);
    assert_eq!(state.total_yield_accrued, 25 * XLM);
    assert_eq!(state.total_assets, 125 * XLM);
    assert_eq!(token.balance(&vault_id), 125 * XLM);
    // +25% across 3 same-day accrues -> 2500 * 12 / 3 = 10_000 bps (100.00%)
    assert_eq!(state.estimated_apy_bps, 10_000);

    assert_eq!(vault.withdraw(&alice, &shares), 125 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_partial_withdrawals_preserve_share_price_and_solvency() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(200 * XLM));
    sac.mint(&admin, &(40 * XLM));

    vault.deposit(&alice, &(200 * XLM));
    vault.accrue(&(40 * XLM)); // 240 XLM / 200 shares = 1.2000

    assert_eq!(vault.price_per_share(), 12_000_000);

    // Withdraw 25% (50 shares -> 60 XLM)
    assert_eq!(vault.withdraw(&alice, &(50 * XLM)), 60 * XLM);
    assert_eq!(vault.price_per_share(), 12_000_000);
    assert_eq!(token.balance(&vault_id), 180 * XLM);

    // Withdraw 50% of remaining (75 shares -> 90 XLM)
    assert_eq!(vault.withdraw(&alice, &(75 * XLM)), 90 * XLM);
    assert_eq!(vault.price_per_share(), 12_000_000);
    assert_eq!(token.balance(&vault_id), 90 * XLM);

    // Withdraw final 75 shares -> 90 XLM
    assert_eq!(vault.withdraw(&alice, &(75 * XLM)), 90 * XLM);
    assert_eq!(token.balance(&alice), 240 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_full_drain_and_fresh_reentry_resets_ratio_to_1_to_1() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(80 * XLM));
    sac.mint(&admin, &(50 * XLM));

    let s1 = vault.deposit(&alice, &(100 * XLM));
    vault.accrue(&(20 * XLM)); // price = 1.20
    assert_eq!(vault.withdraw(&alice, &s1), 120 * XLM);

    // Vault is now empty -> price_per_share returns to 1.0000 and accrue fails with NoActiveShares
    assert_eq!(vault.price_per_share(), PRICE_SCALE);
    assert_eq!(vault.try_accrue(&(5 * XLM)), Err(Ok(VaultError::NoActiveShares)));

    // Bob enters empty vault -> receives 1:1 shares (80 shares for 80 XLM)
    let s2 = vault.deposit(&bob, &(80 * XLM));
    assert_eq!(s2, 80 * XLM);
    assert_eq!(vault.price_per_share(), PRICE_SCALE);

    vault.accrue(&(8 * XLM)); // +10% -> 1.1000
    assert_eq!(vault.price_per_share(), 11_000_000);
    assert_eq!(vault.withdraw(&bob, &s2), 88 * XLM);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_dust_deposit_rejected_with_zero_shares_minted() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let dust_user = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&dust_user, &10);
    sac.mint(&admin, &(100 * XLM));

    vault.deposit(&alice, &(100 * XLM));
    // Double share price to 2.0000 (200 XLM / 100 shares)
    vault.accrue(&(100 * XLM));
    assert_eq!(vault.price_per_share(), 20_000_000);

    // 1 stroop * 100 XLM / 200 XLM = 0 shares -> must return ZeroSharesMinted!
    assert_eq!(
        vault.try_deposit(&dust_user, &1),
        Err(Ok(VaultError::ZeroSharesMinted))
    );
    // 2 stroops -> mints 1 share cleanly
    assert_eq!(vault.deposit(&dust_user, &2), 1);
}

#[test]
fn test_vault_error_cases_and_pause_guardrails() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // Invalid amounts across deposit, withdraw, accrue
    assert_eq!(vault.try_deposit(&alice, &0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_deposit(&alice, &-5), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_withdraw(&alice, &0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_withdraw(&alice, &-1), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_accrue(&0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_accrue(&-10), Err(Ok(VaultError::InvalidAmount)));

    // Accrue on empty vault fails with NoActiveShares
    assert_eq!(vault.try_accrue(&(5 * XLM)), Err(Ok(VaultError::NoActiveShares)));

    // Withdraw when user has 0 shares fails with InsufficientShares
    assert_eq!(
        vault.try_withdraw(&alice, &1),
        Err(Ok(VaultError::InsufficientShares))
    );

    // Deposit works, then withdrawing more shares than owned fails
    let shares = vault.deposit(&alice, &(50 * XLM));
    assert_eq!(
        vault.try_withdraw(&alice, &(shares + 1)),
        Err(Ok(VaultError::InsufficientShares))
    );

    // Pausing blocks new deposits while still allowing existing users to withdraw and admin to accrue!
    vault.set_paused(&true);
    assert!(vault.get_vault_state().paused);
    assert_eq!(
        vault.try_deposit(&alice, &(10 * XLM)),
        Err(Ok(VaultError::VaultPaused))
    );
    assert_eq!(vault.accrue(&(5 * XLM)), 11_000_000);
    assert_eq!(vault.withdraw(&alice, &shares), 55 * XLM);

    // Unpausing restores deposits
    vault.set_paused(&false);
    assert!(!vault.get_vault_state().paused);
    assert_eq!(vault.deposit(&alice, &(10 * XLM)), 10 * XLM);
}

#[test]
#[should_panic]
fn test_accrue_rejects_unauthorized_non_admin() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token_id) = setup_vault_no_auth_mock(&env);
    vault.accrue(&(5 * XLM));
}

#[test]
#[should_panic]
fn test_set_paused_rejects_unauthorized_non_admin() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token_id) = setup_vault_no_auth_mock(&env);
    vault.set_paused(&true);
}

#[test]
#[should_panic]
fn test_deposit_rejects_missing_user_auth() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token_id) = setup_vault_no_auth_mock(&env);
    let alice = Address::generate(&env);
    vault.deposit(&alice, &(10 * XLM));
}

#[test]
#[should_panic]
fn test_withdraw_rejects_missing_user_auth() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token_id) = setup_vault_no_auth_mock(&env);
    let alice = Address::generate(&env);
    vault.withdraw(&alice, &(10 * XLM));
}

#[test]
fn test_apy_switches_to_calendar_annualization_after_one_day() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));

    vault.deposit(&alice, &(100 * XLM));

    // Advance 30 days (~518,400 ledgers) and accrue 1 XLM (+1.00% in 30 days -> 12.16% APY)
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 30 * DAY_IN_LEDGERS);
    vault.accrue(&XLM);

    let state = vault.get_vault_state();
    assert_eq!(state.estimated_apy_bps, 1216);
    assert_eq!(state.last_accrue_ledger, env.ledger().sequence());
}

#[test]
fn test_apy_365_days_equals_exact_realized_bps_and_caps_at_500_percent() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(2_000 * XLM));

    vault.deposit(&alice, &(100 * XLM));

    // Advance exactly 365 days and accrue 12 XLM (+12.00% -> 1200 bps APY)
    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 365 * DAY_IN_LEDGERS);
    vault.accrue(&(12 * XLM));
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 1200);

    // Massive accrue (+1000 XLM -> >1000% realized) must cap cleanly at 50_000 bps (500.00%)
    vault.accrue(&(1_000 * XLM));
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 50_000);
}

#[test]
fn test_same_day_apy_caps_at_500_percent() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(500 * XLM));

    vault.deposit(&alice, &(100 * XLM));
    // +100% in 1 accrue -> 10_000 * 12 = 120_000 bps -> capped at 50_000 bps
    vault.accrue(&(100 * XLM));
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 50_000);
}

#[test]
fn test_events_published_for_all_state_mutations() {
    let env = Env::default();
    let (vault, vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));

    let shares = vault.deposit(&alice, &(100 * XLM));
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "deposit must publish exactly 1 Deposited event"
    );

    vault.accrue(&(5 * XLM));
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "accrue must publish exactly 1 YieldAccrued event"
    );

    vault.set_paused(&true);
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "set_paused must publish exactly 1 PauseUpdated event"
    );

    vault.withdraw(&alice, &shares);
    assert_eq!(
        env.events().all().filter_by_contract(&vault_id).events().len(),
        1,
        "withdraw must publish exactly 1 Withdrawn event"
    );
}

#[test]
fn test_odd_stroop_amounts_rounding_favors_vault_solvency() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);
    let carol = Address::generate(&env);

    // Prime/odd stroop amounts that force integer division remainders
    let a_dep = 333_333_337i128;
    let b_dep = 777_777_773i128;
    let c_dep = 111_111_119i128;
    let y1 = 17_777_777i128;
    let y2 = 29_999_993i128;

    sac.mint(&alice, &a_dep);
    sac.mint(&bob, &b_dep);
    sac.mint(&carol, &c_dep);
    sac.mint(&admin, &(y1 + y2));

    let sa = vault.deposit(&alice, &a_dep);
    vault.accrue(&y1);
    let sb = vault.deposit(&bob, &b_dep);
    vault.accrue(&y2);
    let sc = vault.deposit(&carol, &c_dep);

    assert_eq!(token.balance(&vault_id), vault.get_vault_state().total_assets);

    // Withdraw all 3 in staggered order — vault MUST stay solvent (never underflow or run out)
    let out_b = vault.withdraw(&bob, &sb);
    assert_eq!(token.balance(&vault_id), vault.get_vault_state().total_assets);

    let out_c = vault.withdraw(&carol, &sc);
    assert_eq!(token.balance(&vault_id), vault.get_vault_state().total_assets);

    let out_a = vault.withdraw(&alice, &sa);
    assert_eq!(token.balance(&vault_id), vault.get_vault_state().total_assets);

    // Exact sum of payouts equals total inflows (no leaked or invented stroops)
    assert_eq!(out_a + out_b + out_c, a_dep + b_dep + c_dep + y1 + y2);
    assert_eq!(token.balance(&vault_id), 0);
    // Early depositors earned strictly more than their principal
    assert!(out_a > a_dep);
    assert!(out_b > b_dep);
    assert!(out_c >= c_dep - 1);
}

#[test]
fn test_five_user_interleaved_stress_invariants() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);

    let users = [
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
    ];
    let deposits = [10 * XLM, 25 * XLM, 60 * XLM, 120 * XLM, 45 * XLM];
    for (u, amt) in users.iter().zip(deposits.iter()) {
        sac.mint(u, amt);
    }
    sac.mint(&admin, &(100 * XLM));

    // Wave 1: U0 & U1 deposit, accrue +7 XLM
    vault.deposit(&users[0], &deposits[0]);
    vault.deposit(&users[1], &deposits[1]);
    vault.accrue(&(7 * XLM));

    // Wave 2: U2 deposits, U0 withdraws half, accrue +13 XLM
    vault.deposit(&users[2], &deposits[2]);
    let u0_half = vault.shares_of(&users[0]) / 2;
    vault.withdraw(&users[0], &u0_half);
    vault.accrue(&(13 * XLM));

    // Wave 3: U3 & U4 deposit, accrue +25 XLM, U1 withdraws all
    vault.deposit(&users[3], &deposits[3]);
    vault.deposit(&users[4], &deposits[4]);
    vault.accrue(&(25 * XLM));
    let u1_all = vault.shares_of(&users[1]);
    let u1_out = vault.withdraw(&users[1], &u1_all);
    assert!(u1_out > deposits[1]);

    // Invariant check mid-flight: total_shares equals sum of user shares, balance == total_assets
    let state = vault.get_vault_state();
    let sum_shares: i128 = users.iter().map(|u| vault.shares_of(u)).sum();
    assert_eq!(state.total_shares, sum_shares);
    assert_eq!(token.balance(&vault_id), state.total_assets);

    // Final wave: everyone remaining withdraws 100%
    for u in &users {
        let rem = vault.shares_of(u);
        if rem > 0 {
            vault.withdraw(u, &rem);
        }
    }

    assert_eq!(vault.get_vault_state().total_shares, 0);
    assert_eq!(vault.get_vault_state().total_assets, 0);
    assert_eq!(token.balance(&vault_id), 0);

    let total_paid_out: i128 = users.iter().map(|u| token.balance(u)).sum();
    let total_deposited: i128 = deposits.iter().sum();
    assert_eq!(total_paid_out, total_deposited + 45 * XLM);
}
