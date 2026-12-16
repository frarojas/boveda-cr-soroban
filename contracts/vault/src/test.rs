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

#[test]
fn test_deterministic_invariant_fuzz_80_steps_six_users() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);

    let users = [
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
    ];

    let initial_user_mint = 500 * XLM;
    for u in &users {
        sac.mint(u, &initial_user_mint);
    }
    let initial_admin_mint = 1_000 * XLM;
    sac.mint(&admin, &initial_admin_mint);

    let mut seed: u64 = 0x5EED_CAFE_1234_ABCD;
    let mut next_rand = || -> u64 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        seed >> 16
    };

    let mut total_accrued_by_admin: i128 = 0;

    for step in 0..80u32 {
        let r = next_rand();
        let u = &users[(r as usize) % users.len()];
        let op = (r >> 8) % 10;

        if step % 19 == 0 {
            env.ledger().with_mut(|li| {
                li.sequence_number += 500;
            });
        }

        match op {
            0..=4 => {
                // Deposit between 1 and 40 XLM
                let amt = (((r >> 16) % 40) as i128 + 1) * XLM + ((r % 997) as i128);
                if !vault.get_vault_state().paused && token.balance(u) >= amt {
                    let shares = vault.deposit(u, &amt);
                    assert!(shares > 0);
                }
            }
            5..=7 => {
                // Partial or full withdraw
                let user_shares = vault.shares_of(u);
                if user_shares > 10 {
                    let pct = ((r >> 16) % 100) as i128 + 1;
                    let burn = (user_shares * pct) / 100;
                    if burn > 0 {
                        let out = vault.withdraw(u, &burn);
                        assert!(out > 0);
                    }
                }
            }
            8 => {
                // Admin accrue between 0.5 and 8 XLM
                let state_before = vault.get_vault_state();
                if state_before.total_shares > 0 {
                    let pps_before = vault.price_per_share();
                    let y = (((r >> 16) % 15) as i128 + 1) * (XLM / 2);
                    if token.balance(&admin) >= y {
                        let pps_after = vault.accrue(&y);
                        total_accrued_by_admin += y;
                        assert!(pps_after >= pps_before);
                    }
                }
            }
            _ => {
                // Toggle pause and immediately verify withdrawals still work if paused
                let currently_paused = vault.get_vault_state().paused;
                vault.set_paused(&!currently_paused);
                if !currently_paused {
                    let s = vault.shares_of(u);
                    if s > 20 {
                        let out = vault.withdraw(u, &(s / 4));
                        assert!(out > 0);
                    }
                    vault.set_paused(&false);
                }
            }
        }

        // Core financial invariants MUST hold at every single step
        let state = vault.get_vault_state();
        let sum_shares: i128 = users.iter().map(|acc| vault.shares_of(acc)).sum();
        assert_eq!(state.total_shares, sum_shares, "share conservation failed at step {step}");
        assert_eq!(
            token.balance(&vault_id),
            state.total_assets,
            "1:1 SAC solvency invariant failed at step {step}"
        );
        assert!(state.price_per_share >= PRICE_SCALE);
    }

    // Drain every remaining user share and verify exact conservation of value
    for u in &users {
        let rem = vault.shares_of(u);
        if rem > 0 {
            vault.withdraw(u, &rem);
        }
    }

    assert_eq!(vault.get_vault_state().total_shares, 0);
    assert_eq!(vault.get_vault_state().total_assets, 0);
    assert_eq!(token.balance(&vault_id), 0);

    let sum_user_balances: i128 = users.iter().map(|u| token.balance(u)).sum();
    assert_eq!(
        sum_user_balances,
        initial_user_mint * (users.len() as i128) + total_accrued_by_admin
    );
}

#[test]
fn test_direct_token_donation_does_not_corrupt_share_price_or_accounting() {
    let env = Env::default();
    let (vault, vault_id, _admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let attacker = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&attacker, &(500 * XLM));

    // Attacker sends tokens directly to vault address outside deposit()
    token.transfer(&attacker, &vault_id, &(500 * XLM));

    // Vault internal accounting ignores unsolicited donation -> no first-depositor inflation attack!
    assert_eq!(vault.get_vault_state().total_assets, 0);
    assert_eq!(vault.price_per_share(), PRICE_SCALE);

    let shares = vault.deposit(&alice, &(100 * XLM));
    assert_eq!(shares, 100 * XLM);
    assert_eq!(vault.price_per_share(), PRICE_SCALE);
    assert_eq!(vault.convert_to_assets(&shares), 100 * XLM);
    assert_eq!(token.balance(&vault_id), 600 * XLM); // 100 accounted + 500 unsolicited buffer

    let out = vault.withdraw(&alice, &shares);
    assert_eq!(out, 100 * XLM);
}

#[test]
fn test_sub_day_multiple_accrues_average_monthly_apy_properly() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));
    vault.deposit(&alice, &(100 * XLM));

    // Two same-day accrues of +5 XLM each -> +10% realized across 2 cycles => avg 5%/cycle * 12 = 60%
    vault.accrue(&(5 * XLM));
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 6_000);

    vault.accrue(&(5 * XLM));
    let state = vault.get_vault_state();
    assert_eq!(state.accrue_count, 2);
    assert_eq!(state.price_per_share, 11_000_000);
    assert_eq!(state.estimated_apy_bps, 6_000);
}

#[test]
fn test_apy_exact_1_day_15_days_365_days_calendar_boundaries() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));
    vault.deposit(&alice, &(100 * XLM));

    // +1% gain after exactly 1 day -> 100 bps * 365 / 1 = 36_500 bps (365.00%)
    env.ledger().with_mut(|li| {
        li.sequence_number += DAY_IN_LEDGERS;
    });
    vault.accrue(&XLM);
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 36_500);

    // Advance to 15 days total (+14 days) with same +1% -> 100 * 365 / 15 = 2_433 bps
    env.ledger().with_mut(|li| {
        li.sequence_number += 14 * DAY_IN_LEDGERS;
    });
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 2_433);

    // Advance to 365 days total (+350 days) -> 100 * 365 / 365 = 100 bps (1.00%)
    env.ledger().with_mut(|li| {
        li.sequence_number += 350 * DAY_IN_LEDGERS;
    });
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 100);
}

#[test]
fn test_apy_caps_at_50000_bps_for_extreme_yield() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(10 * XLM));
    sac.mint(&admin, &(500 * XLM));
    vault.deposit(&alice, &(10 * XLM));

    // +500% in 1 cycle -> capped strictly at 50_000 bps (500.00%)
    vault.accrue(&(50 * XLM));
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 50_000);
}

#[test]
fn test_apy_resets_to_zero_when_vault_emptied_and_price_returns_to_1() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(10 * XLM));
    let s = vault.deposit(&alice, &(100 * XLM));
    vault.accrue(&(10 * XLM));
    assert!(vault.get_vault_state().estimated_apy_bps > 0);

    vault.withdraw(&alice, &s);
    assert_eq!(vault.price_per_share(), PRICE_SCALE);
    assert_eq!(vault.get_vault_state().estimated_apy_bps, 0);
}

#[test]
fn test_convert_to_assets_edge_cases_and_monotonicity() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));
    vault.deposit(&alice, &(100 * XLM));
    vault.accrue(&(20 * XLM)); // 1.20 XLM/share

    assert_eq!(vault.convert_to_assets(&0), 0);
    assert_eq!(vault.convert_to_assets(&-1), 0);
    assert_eq!(vault.convert_to_assets(&XLM), 12_000_000);
    assert_eq!(vault.convert_to_assets(&(50 * XLM)), 60 * XLM);
    assert_eq!(vault.convert_to_assets(&(100 * XLM)), 120 * XLM);
}

#[test]
fn test_convert_to_assets_extreme_i128_max_saturates_without_panic() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    vault.deposit(&alice, &(100 * XLM));
    // i128::MAX saturates via saturating_mul and divides safely without panicking
    assert_eq!(vault.convert_to_assets(&i128::MAX), i128::MAX / (100 * XLM));
}

#[test]
fn test_deposit_extreme_large_whale_amount_no_overflow() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let whale = Address::generate(&env);

    let whale_dep = 100_000_000 * XLM; // 100M XLM
    let whale_yield = 5_000_000 * XLM; // 5M XLM
    sac.mint(&whale, &whale_dep);
    sac.mint(&admin, &whale_yield);

    let shares = vault.deposit(&whale, &whale_dep);
    assert_eq!(shares, whale_dep);

    let pps = vault.accrue(&whale_yield);
    assert_eq!(pps, 10_500_000);
    assert_eq!(vault.convert_to_assets(&shares), whale_dep + whale_yield);

    let out = vault.withdraw(&whale, &shares);
    assert_eq!(out, whale_dep + whale_yield);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_deposit_minimal_one_stroop_first_depositor_and_withdraw() {
    let env = Env::default();
    let (vault, vault_id, _admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &1);
    let shares = vault.deposit(&alice, &1);
    assert_eq!(shares, 1);
    assert_eq!(vault.shares_of(&alice), 1);

    let out = vault.withdraw(&alice, &1);
    assert_eq!(out, 1);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_deposit_negative_amount_returns_invalid_amount() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, _sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    assert_eq!(
        vault.try_deposit(&alice, &(-5 * XLM)),
        Err(Ok(VaultError::InvalidAmount))
    );
    assert_eq!(
        vault.try_deposit(&alice, &i128::MIN),
        Err(Ok(VaultError::InvalidAmount))
    );
}

#[test]
fn test_withdraw_zero_and_negative_shares_return_invalid_amount() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(10 * XLM));
    vault.deposit(&alice, &(10 * XLM));

    assert_eq!(vault.try_withdraw(&alice, &0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_withdraw(&alice, &-1), Err(Ok(VaultError::InvalidAmount)));
}

#[test]
fn test_withdraw_by_account_with_zero_shares_fails() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(50 * XLM));
    vault.deposit(&alice, &(50 * XLM));

    assert_eq!(
        vault.try_withdraw(&bob, &1),
        Err(Ok(VaultError::InsufficientShares))
    );
}

#[test]
fn test_withdraw_one_stroop_more_than_balance_fails() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(50 * XLM));
    let shares = vault.deposit(&alice, &(50 * XLM));

    assert_eq!(
        vault.try_withdraw(&alice, &(shares + 1)),
        Err(Ok(VaultError::InsufficientShares))
    );
    assert_eq!(vault.shares_of(&alice), shares);
}

#[test]
fn test_accrue_zero_and_negative_yield_return_invalid_amount() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(10 * XLM));
    vault.deposit(&alice, &(10 * XLM));

    assert_eq!(vault.try_accrue(&0), Err(Ok(VaultError::InvalidAmount)));
    assert_eq!(vault.try_accrue(&-100), Err(Ok(VaultError::InvalidAmount)));
}

#[test]
fn test_accrue_fails_on_empty_vault_after_full_drain() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(10 * XLM));
    sac.mint(&admin, &(10 * XLM));
    let s = vault.deposit(&alice, &(10 * XLM));
    vault.withdraw(&alice, &s);

    assert_eq!(vault.try_accrue(&XLM), Err(Ok(VaultError::NoActiveShares)));
}

#[test]
fn test_accrue_fails_if_admin_has_insufficient_token_balance() {
    let env = Env::default();
    let (vault, vault_id, _admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(10 * XLM));
    vault.deposit(&alice, &(10 * XLM));

    // Admin has 0 XLM minted -> token transfer inside accrue fails cleanly without mutating vault
    assert!(vault.try_accrue(&(5 * XLM)).is_err());
    assert_eq!(vault.get_vault_state().total_assets, 10 * XLM);
    assert_eq!(vault.get_vault_state().accrue_count, 0);
    assert_eq!(token.balance(&vault_id), 10 * XLM);
}

#[test]
fn test_deposit_fails_if_user_has_insufficient_token_balance() {
    let env = Env::default();
    let (vault, vault_id, _admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(5 * XLM));
    assert!(vault.try_deposit(&alice, &(10 * XLM)).is_err());
    assert_eq!(vault.shares_of(&alice), 0);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_set_paused_idempotent_true_true_and_false_false_emits_events() {
    let env = Env::default();
    let (vault, vault_id, _admin, _token, _sac) = setup_vault(&env);

    vault.set_paused(&true);
    assert_eq!(env.events().all().filter_by_contract(&vault_id).events().len(), 1);
    assert!(vault.get_vault_state().paused);

    vault.set_paused(&true);
    assert_eq!(env.events().all().filter_by_contract(&vault_id).events().len(), 1);
    assert!(vault.get_vault_state().paused);

    vault.set_paused(&false);
    assert_eq!(env.events().all().filter_by_contract(&vault_id).events().len(), 1);
    assert!(!vault.get_vault_state().paused);
}

#[test]
fn test_pause_blocks_deposit_but_allows_accrue_and_withdraw() {
    let env = Env::default();
    let (vault, _vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(50 * XLM));
    sac.mint(&admin, &(10 * XLM));

    let s = vault.deposit(&alice, &(100 * XLM));
    vault.set_paused(&true);

    // Deposits blocked
    assert_eq!(
        vault.try_deposit(&bob, &(50 * XLM)),
        Err(Ok(VaultError::VaultPaused))
    );
    // Admin accrue still works while paused
    assert_eq!(vault.accrue(&(10 * XLM)), 11_000_000);
    // User withdraw still works while paused
    assert_eq!(vault.withdraw(&alice, &s), 110 * XLM);
    assert_eq!(token.balance(&alice), 110 * XLM);
}

#[test]
fn test_auth_verification_deposit_requires_exact_from_auth() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(20 * XLM));
    vault.deposit(&alice, &(20 * XLM));

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, alice);
}

#[test]
fn test_auth_verification_withdraw_requires_exact_from_auth() {
    let env = Env::default();
    let (vault, _vault_id, _admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(20 * XLM));
    let s = vault.deposit(&alice, &(20 * XLM));
    vault.withdraw(&alice, &s);

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, alice);
}

#[test]
fn test_auth_verification_accrue_requires_exact_admin_auth() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(20 * XLM));
    sac.mint(&admin, &(5 * XLM));
    vault.deposit(&alice, &(20 * XLM));
    vault.accrue(&(5 * XLM));

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, admin);
}

#[test]
fn test_auth_verification_set_paused_requires_exact_admin_auth() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, _sac) = setup_vault(&env);

    vault.set_paused(&true);
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, admin);
}

#[test]
fn test_last_accrue_ledger_updates_monotonically_across_ledgers() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(30 * XLM));
    vault.deposit(&alice, &(100 * XLM));
    assert_eq!(vault.get_vault_state().last_accrue_ledger, 0);

    env.ledger().with_mut(|li| li.sequence_number = 500);
    vault.accrue(&(5 * XLM));
    assert_eq!(vault.get_vault_state().last_accrue_ledger, 500);

    env.ledger().with_mut(|li| li.sequence_number = 12_500);
    vault.accrue(&(5 * XLM));
    assert_eq!(vault.get_vault_state().last_accrue_ledger, 12_500);
}

#[test]
fn test_ttl_survival_after_large_ledger_jump_with_activity() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));
    let s = vault.deposit(&alice, &(100 * XLM));

    // Jump 100_000 ledgers (~5.7 days) inside TTL extension window
    env.ledger().with_mut(|li| li.sequence_number += 100_000);
    vault.accrue(&(10 * XLM));

    env.ledger().with_mut(|li| li.sequence_number += 100_000);
    assert_eq!(vault.shares_of(&alice), s);
    assert_eq!(vault.withdraw(&alice, &s), 110 * XLM);
}

#[test]
fn test_single_depositor_many_small_sequential_deposits_and_accrues() {
    let env = Env::default();
    let (vault, vault_id, admin, token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(10 * XLM));

    for _ in 0..10 {
        vault.deposit(&alice, &(10 * XLM));
        vault.accrue(&XLM);
    }

    let state = vault.get_vault_state();
    assert_eq!(state.accrue_count, 10);
    assert_eq!(state.total_assets, 110 * XLM);
    assert_eq!(token.balance(&vault_id), 110 * XLM);

    let all = vault.shares_of(&alice);
    let out = vault.withdraw(&alice, &all);
    assert_eq!(out, 110 * XLM);
}

#[test]
fn test_two_equal_depositors_split_yield_exactly_50_50() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(50 * XLM));
    sac.mint(&bob, &(50 * XLM));
    sac.mint(&admin, &(20 * XLM));

    let sa = vault.deposit(&alice, &(50 * XLM));
    let sb = vault.deposit(&bob, &(50 * XLM));
    assert_eq!(sa, sb);

    vault.accrue(&(20 * XLM));
    assert_eq!(vault.withdraw(&alice, &sa), 60 * XLM);
    assert_eq!(vault.withdraw(&bob, &sb), 60 * XLM);
}

#[test]
fn test_late_depositor_does_not_capture_prior_yield() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let early = Address::generate(&env);
    let late = Address::generate(&env);

    sac.mint(&early, &(100 * XLM));
    sac.mint(&late, &(100 * XLM));
    sac.mint(&admin, &(25 * XLM));

    let s_early = vault.deposit(&early, &(100 * XLM));
    vault.accrue(&(25 * XLM)); // price is now 1.2500

    let s_late = vault.deposit(&late, &(100 * XLM)); // buys 80 shares @ 1.25
    assert_eq!(s_late, 80 * XLM);

    // Immediate exit by late depositor yields 100 XLM (0 unearned profit)
    assert_eq!(vault.withdraw(&late, &s_late), 100 * XLM);
    // Early depositor keeps 100% of the +25 XLM yield
    assert_eq!(vault.withdraw(&early, &s_early), 125 * XLM);
}

#[test]
fn test_partial_withdraw_preserves_exact_price_per_share() {
    let env = Env::default();
    let (vault, _vault_id, admin, _token, sac) = setup_vault(&env);
    let alice = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(10 * XLM));

    let shares = vault.deposit(&alice, &(100 * XLM));
    vault.accrue(&(10 * XLM)); // 1.1000
    assert_eq!(vault.price_per_share(), 11_000_000);

    let out1 = vault.withdraw(&alice, &(shares / 4)); // 25 shares -> 27.5 XLM
    assert_eq!(out1, 275_000_000);
    assert_eq!(vault.price_per_share(), 11_000_000);

    let out2 = vault.withdraw(&alice, &(shares / 4));
    assert_eq!(out2, 275_000_000);
    assert_eq!(vault.price_per_share(), 11_000_000);
}
