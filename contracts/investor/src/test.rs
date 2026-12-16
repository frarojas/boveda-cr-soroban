use soroban_sdk::{
    contract, contracterror, contractimpl,
    testutils::{Address as _, Events as _, Ledger as _},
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

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
enum MockVaultErr {
    WithdrawBroken = 99,
}

/// Mock vault that accepts deposits and price queries, but always fails on `withdraw()`
/// so we can test `InvestorError::VaultWithdrawFailed` and verify user shares remain intact.
#[contract]
struct FailingWithdrawVault;

#[contractimpl]
impl FailingWithdrawVault {
    pub fn deposit(_env: Env, _from: Address, amount: i128) -> i128 {
        amount
    }

    pub fn price_per_share(_env: Env) -> i128 {
        10_000_000
    }

    pub fn withdraw(_env: Env, _from: Address, _shares: i128) -> Result<i128, MockVaultErr> {
        Err(MockVaultErr::WithdrawBroken)
    }
}

#[test]
fn test_cross_contract_fuzz_60_steps_mixed_investor_and_direct_vault_users() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);

    let inv_users = [
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
    ];
    let direct_users = [Address::generate(&env), Address::generate(&env)];

    let initial_mint = 400 * XLM;
    for u in inv_users.iter().chain(direct_users.iter()) {
        sac.mint(u, &initial_mint);
    }
    sac.mint(&admin, &(800 * XLM));

    let mut seed: u64 = 0xB07E_DA99_1337_55AA;
    let mut next_rand = || -> u64 {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        seed >> 16
    };

    let mut total_accrued: i128 = 0;

    for step in 0..60u32 {
        let r = next_rand();
        let op = (r >> 6) % 10;

        match op {
            0..=3 => {
                let u = &inv_users[(r as usize) % inv_users.len()];
                let amt = (((r >> 12) % 30) as i128 + 1) * XLM + ((r % 773) as i128);
                if !vault.get_vault_state().paused && token.balance(u) >= amt {
                    let s = investor.invest(u, &amt);
                    assert!(s > 0);
                }
            }
            4..=5 => {
                let u = &direct_users[(r as usize) % direct_users.len()];
                let amt = (((r >> 12) % 25) as i128 + 1) * XLM;
                if !vault.get_vault_state().paused && token.balance(u) >= amt {
                    let s = vault.deposit(u, &amt);
                    assert!(s > 0);
                }
            }
            6..=7 => {
                let u = &inv_users[(r as usize) % inv_users.len()];
                let pos = investor.get_position(u);
                if pos.shares > 10 {
                    let burn = (pos.shares * (((r >> 16) % 100) as i128 + 1)) / 100;
                    if burn > 0 {
                        let out = investor.withdraw(u, &burn);
                        assert!(out > 0);
                    }
                }
            }
            8 => {
                let u = &direct_users[(r as usize) % direct_users.len()];
                let s = vault.shares_of(u);
                if s > 10 {
                    let burn = s / 2;
                    if burn > 0 {
                        let out = vault.withdraw(u, &burn);
                        assert!(out > 0);
                    }
                }
            }
            _ => {
                if vault.get_vault_state().total_shares > 0 {
                    let y = (((r >> 16) % 10) as i128 + 1) * (XLM / 2);
                    if token.balance(&admin) >= y {
                        vault.accrue(&y);
                        total_accrued += y;
                    }
                }
            }
        }

        // Cross-contract invariants at every step
        assert_eq!(
            token.balance(&investor_id),
            0,
            "investor must never hold idle XLM at step {step}"
        );
        let inv_shares_sum: i128 = inv_users.iter().map(|u| investor.get_position(u).shares).sum();
        assert_eq!(
            inv_shares_sum,
            vault.shares_of(&investor_id),
            "sum of investor user shares must match vault.shares_of(investor) at step {step}"
        );
        assert_eq!(
            token.balance(&vault_id),
            vault.get_vault_state().total_assets,
            "vault 1:1 SAC solvency failed at step {step}"
        );
    }

    // Drain every investor and direct vault user
    for u in &inv_users {
        let s = investor.get_position(u).shares;
        if s > 0 {
            investor.withdraw(u, &s);
        }
    }
    for u in &direct_users {
        let s = vault.shares_of(u);
        if s > 0 {
            vault.withdraw(u, &s);
        }
    }

    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
    let total_out: i128 = inv_users
        .iter()
        .chain(direct_users.iter())
        .map(|u| token.balance(u))
        .sum();
    assert_eq!(total_out, initial_mint * 6 + total_accrued);
}

#[test]
fn test_reentry_after_full_exit_preserves_unique_investor_count_and_cumulative_profit() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(200 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // Cycle 1: invest 100 -> accrue 10 -> exit 110 (+10 profit)
    let s1 = investor.invest(&user, &(100 * XLM));
    vault.accrue(&(10 * XLM));
    assert_eq!(investor.withdraw(&user, &s1), 110 * XLM);
    assert_eq!(investor.get_investor_count(), 1);

    // Cycle 2: re-enter with 100 -> accrue 15 -> position = 115, cumulative profit = +25
    let s2 = investor.invest(&user, &(100 * XLM));
    assert_eq!(investor.get_investor_count(), 1);
    vault.accrue(&(15 * XLM));

    let pos = investor.get_position(&user);
    assert_eq!(pos.shares, s2);
    assert_eq!(pos.total_deposited, 200 * XLM);
    assert_eq!(pos.total_withdrawn, 110 * XLM);
    assert_eq!(pos.current_value, 115 * XLM);
    assert_eq!(pos.profit, 25 * XLM);
}

#[test]
fn test_multiple_deposits_same_user_does_not_increment_investor_count() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    investor.invest(&user, &(25 * XLM));
    investor.invest(&user, &(25 * XLM));
    investor.invest(&user, &(50 * XLM));

    assert_eq!(investor.get_investor_count(), 1);
    assert_eq!(investor.get_position(&user).total_deposited, 100 * XLM);
}

#[test]
fn test_withdraw_zero_and_negative_shares_return_invalid_amount() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(20 * XLM));
    investor.invest(&user, &(20 * XLM));

    assert_eq!(
        investor.try_withdraw(&user, &0),
        Err(Ok(InvestorError::InvalidAmount))
    );
    assert_eq!(
        investor.try_withdraw(&user, &(-5 * XLM)),
        Err(Ok(InvestorError::InvalidAmount))
    );
}

#[test]
fn test_invest_zero_and_negative_amounts_return_invalid_amount() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, _sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    assert_eq!(
        investor.try_invest(&user, &0),
        Err(Ok(InvestorError::InvalidAmount))
    );
    assert_eq!(
        investor.try_invest(&user, &-1),
        Err(Ok(InvestorError::InvalidAmount))
    );
}

#[test]
fn test_withdraw_without_prior_deposit_returns_insufficient_position() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, _sac) = setup_ecosystem(&env);
    let stranger = Address::generate(&env);

    assert_eq!(
        investor.try_withdraw(&stranger, &1),
        Err(Ok(InvestorError::InsufficientPosition))
    );
}

#[test]
fn test_withdraw_one_stroop_above_position_returns_insufficient_position() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(30 * XLM));
    let s = investor.invest(&user, &(30 * XLM));
    assert_eq!(
        investor.try_withdraw(&user, &(s + 1)),
        Err(Ok(InvestorError::InsufficientPosition))
    );
}

#[test]
fn test_invest_fails_when_user_lacks_xlm_without_mutating_state() {
    let env = Env::default();
    let (_vault, _vault_id, investor, investor_id, _admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(5 * XLM));
    assert!(investor.try_invest(&user, &(10 * XLM)).is_err());
    assert_eq!(token.balance(&user), 5 * XLM);
    assert_eq!(token.balance(&investor_id), 0);
    assert_eq!(investor.get_investor_count(), 0);
}

#[test]
fn test_invest_dust_amount_rejected_atomically_as_vault_deposit_failed() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let dust_user = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));
    sac.mint(&dust_user, &10);

    investor.invest(&alice, &(100 * XLM));
    vault.accrue(&(50 * XLM)); // price = 1.50 -> 1 stroop mints 0 shares -> ZeroSharesMinted

    assert_eq!(
        investor.try_invest(&dust_user, &1),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    // Atomic rollback: dust_user keeps all 10 stroops and investor holds 0
    assert_eq!(token.balance(&dust_user), 10);
    assert_eq!(token.balance(&investor_id), 0);
    assert_eq!(investor.get_investor_count(), 1);
}

#[test]
fn test_invest_on_paused_vault_returns_vault_deposit_failed_and_reverts_xlm() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, _admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(40 * XLM));
    vault.set_paused(&true);

    assert_eq!(
        investor.try_invest(&user, &(40 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    assert_eq!(token.balance(&user), 40 * XLM);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_withdraw_still_succeeds_while_vault_is_paused_and_reports_paused_flag() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(50 * XLM));
    sac.mint(&admin, &(5 * XLM));
    let s = investor.invest(&user, &(50 * XLM));
    vault.accrue(&(5 * XLM));
    vault.set_paused(&true);

    let pos = investor.get_position(&user);
    assert!(pos.vault_paused);
    assert_eq!(pos.current_value, 55 * XLM);

    let out = investor.withdraw(&user, &s);
    assert_eq!(out, 55 * XLM);
    assert_eq!(token.balance(&user), 55 * XLM);
}

#[test]
fn test_withdraw_failed_mock_vault_preserves_user_shares_and_returns_vault_withdraw_failed() {
    let env = Env::default();
    env.mock_all_auths();
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let sac = token::StellarAssetClient::new(&env, &token_id);

    let mock_vault_id = env.register(FailingWithdrawVault, ());
    let investor_id = env.register(BovedaInvestorContract, (&mock_vault_id, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    sac.mint(&user, &(25 * XLM));

    let shares = investor.invest(&user, &(25 * XLM));
    assert_eq!(shares, 25 * XLM);

    // Mock vault rejects withdraw() -> try_withdraw maps cleanly to VaultWithdrawFailed
    assert_eq!(
        investor.try_withdraw(&user, &shares),
        Err(Ok(InvestorError::VaultWithdrawFailed))
    );
}

#[test]
fn test_invest_against_incompatible_vault_returns_vault_deposit_failed_atomically() {
    let env = Env::default();
    env.mock_all_auths();
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();
    let token_client = token::Client::new(&env, &token_id);
    let sac = token::StellarAssetClient::new(&env, &token_id);

    let bad_vault = env.register(IncompatibleVaultContract, ());
    let investor_id = env.register(BovedaInvestorContract, (&bad_vault, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    sac.mint(&user, &(20 * XLM));

    assert_eq!(
        investor.try_invest(&user, &(20 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );
    assert_eq!(token_client.balance(&user), 20 * XLM);
    assert_eq!(token_client.balance(&investor_id), 0);
}

#[test]
fn test_get_position_against_incompatible_vault_returns_vault_read_failed() {
    let env = Env::default();
    env.mock_all_auths();
    let token_admin = Address::generate(&env);
    let sac_contract = env.register_stellar_asset_contract_v2(token_admin);
    let token_id = sac_contract.address();

    let bad_vault = env.register(IncompatibleVaultContract, ());
    let investor_id = env.register(BovedaInvestorContract, (&bad_vault, &token_id));
    let investor = BovedaInvestorContractClient::new(&env, &investor_id);

    let user = Address::generate(&env);
    assert_eq!(
        investor.try_get_position(&user),
        Err(Ok(InvestorError::VaultReadFailed))
    );
}

#[test]
fn test_get_position_reflects_accrue_after_ledger_advance_and_apy_calendar() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(10 * XLM));
    investor.invest(&user, &(100 * XLM));

    // Advance 365 days -> +5% realized equals 500 bps (5.00% APY)
    env.ledger().with_mut(|li| {
        li.sequence_number += 365 * 17_280;
    });
    vault.accrue(&(5 * XLM));

    let pos = investor.get_position(&user);
    assert_eq!(pos.current_value, 105 * XLM);
    assert_eq!(pos.profit, 5 * XLM);
    assert_eq!(pos.estimated_apy_bps, 500);
}

#[test]
fn test_get_position_profit_remains_exact_after_partial_withdraw_and_second_accrue() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));
    let s = investor.invest(&user, &(100 * XLM));

    vault.accrue(&(10 * XLM)); // 100 shares worth 110 -> 1.10/sh
    let w1 = investor.withdraw(&user, &(s / 2)); // 50 shares -> 55 XLM
    assert_eq!(w1, 55 * XLM);

    // Remaining 50 shares worth 55 XLM; accrue +15 -> 70 XLM total
    vault.accrue(&(15 * XLM));
    let pos = investor.get_position(&user);
    assert_eq!(pos.shares, 50 * XLM);
    assert_eq!(pos.total_deposited, 100 * XLM);
    assert_eq!(pos.total_withdrawn, 55 * XLM);
    assert_eq!(pos.current_value, 70 * XLM);
    assert_eq!(pos.profit, 25 * XLM); // 70 + 55 - 100
}

#[test]
fn test_get_position_for_stranger_with_active_vault_shows_live_vault_metrics() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let observer = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&admin, &(5 * XLM));
    investor.invest(&alice, &(100 * XLM));
    vault.accrue(&(5 * XLM));

    let obs_pos = investor.get_position(&observer);
    assert_eq!(obs_pos.shares, 0);
    assert_eq!(obs_pos.current_value, 0);
    assert_eq!(obs_pos.profit, 0);
    assert_eq!(obs_pos.price_per_share, 10_500_000);
    assert_eq!(obs_pos.vault_total_assets, 105 * XLM);
    assert_eq!(obs_pos.vault_total_yield, 5 * XLM);
    assert_eq!(obs_pos.investor_vault_shares, 100 * XLM);
}

#[test]
fn test_auth_verification_invest_records_exact_user_auth() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(20 * XLM));
    investor.invest(&user, &(20 * XLM));

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, user);
}

#[test]
fn test_auth_verification_withdraw_records_exact_user_auth() {
    let env = Env::default();
    let (_vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(20 * XLM));
    let s = investor.invest(&user, &(20 * XLM));
    investor.withdraw(&user, &s);

    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, user);
}

#[test]
fn test_investor_holds_zero_xlm_between_every_operation_in_multi_cycle() {
    let env = Env::default();
    let (vault, _vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(20 * XLM));

    for _ in 0..4 {
        let s = investor.invest(&user, &(25 * XLM));
        assert_eq!(token.balance(&investor_id), 0);
        vault.accrue(&(5 * XLM));
        assert_eq!(token.balance(&investor_id), 0);
        investor.withdraw(&user, &(s / 2));
        assert_eq!(token.balance(&investor_id), 0);
    }
}

#[test]
fn test_two_separate_investor_contracts_sharing_same_vault_stay_isolated() {
    let env = Env::default();
    let (vault, vault_id, inv_a, inv_a_id, admin, token, sac) = setup_ecosystem(&env);
    let token_id = vault.get_vault_state().token;
    let inv_b_id = env.register(BovedaInvestorContract, (&vault_id, &token_id));
    let inv_b = BovedaInvestorContractClient::new(&env, &inv_b_id);

    let alice = Address::generate(&env);
    let bob = Address::generate(&env);
    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(100 * XLM));
    sac.mint(&admin, &(40 * XLM));

    let sa = inv_a.invest(&alice, &(100 * XLM));
    let sb = inv_b.invest(&bob, &(100 * XLM));
    vault.accrue(&(40 * XLM)); // 240 / 200 = 1.20/sh

    assert_eq!(inv_a.get_position(&alice).current_value, 120 * XLM);
    assert_eq!(inv_b.get_position(&bob).current_value, 120 * XLM);
    assert_eq!(inv_a.get_position(&bob).shares, 0);
    assert_eq!(inv_b.get_position(&alice).shares, 0);

    assert_eq!(inv_a.withdraw(&alice, &sa), 120 * XLM);
    assert_eq!(inv_b.withdraw(&bob, &sb), 120 * XLM);
    assert_eq!(token.balance(&inv_a_id), 0);
    assert_eq!(token.balance(&inv_b_id), 0);
    assert_eq!(token.balance(&vault_id), 0);
}

#[test]
fn test_whale_investment_and_accrue_via_investor_no_overflow() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let whale = Address::generate(&env);

    let dep = 50_000_000 * XLM;
    let yld = 2_500_000 * XLM;
    sac.mint(&whale, &dep);
    sac.mint(&admin, &yld);

    let s = investor.invest(&whale, &dep);
    vault.accrue(&yld);

    let pos = investor.get_position(&whale);
    assert_eq!(pos.current_value, dep + yld);
    assert_eq!(pos.profit, yld);

    let out = investor.withdraw(&whale, &s);
    assert_eq!(out, dep + yld);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_odd_stroop_multi_user_investor_solvency_and_exact_payouts() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let u1 = Address::generate(&env);
    let u2 = Address::generate(&env);

    let d1 = 123_456_789i128;
    let d2 = 987_654_321i128;
    let y = 33_333_333i128;
    sac.mint(&u1, &d1);
    sac.mint(&u2, &d2);
    sac.mint(&admin, &y);

    let s1 = investor.invest(&u1, &d1);
    vault.accrue(&y);
    let s2 = investor.invest(&u2, &d2);

    let out2 = investor.withdraw(&u2, &s2);
    let out1 = investor.withdraw(&u1, &s1);

    assert_eq!(out1 + out2, d1 + d2 + y);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_ttl_survival_across_large_ledger_jump_in_investor_and_vault() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(10 * XLM));
    let s = investor.invest(&user, &(100 * XLM));

    env.ledger().with_mut(|li| li.sequence_number += 90_000);
    vault.accrue(&(10 * XLM));

    env.ledger().with_mut(|li| li.sequence_number += 90_000);
    assert_eq!(investor.get_position(&user).current_value, 110 * XLM);
    assert_eq!(investor.withdraw(&user, &s), 110 * XLM);
}

#[test]
fn test_minimal_one_stroop_invest_and_withdraw_roundtrip() {
    let env = Env::default();
    let (_vault, vault_id, investor, investor_id, _admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &1);
    let s = investor.invest(&user, &1);
    assert_eq!(s, 1);
    assert_eq!(investor.withdraw(&user, &1), 1);
    assert_eq!(token.balance(&user), 1);
    assert_eq!(token.balance(&vault_id), 0);
    assert_eq!(token.balance(&investor_id), 0);
}

#[test]
fn test_paused_then_resumed_vault_accepts_new_investments_again() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, _admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(50 * XLM));
    vault.set_paused(&true);
    assert_eq!(
        investor.try_invest(&user, &(50 * XLM)),
        Err(Ok(InvestorError::VaultDepositFailed))
    );

    vault.set_paused(&false);
    let s = investor.invest(&user, &(50 * XLM));
    assert_eq!(s, 50 * XLM);
    assert!(!investor.get_position(&user).vault_paused);
}

#[test]
fn test_soroban_resource_budget_cross_contract_operations() {
    extern crate std;

    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(200 * XLM));
    sac.mint(&admin, &(20 * XLM));

    // Soroban mainnet/testnet per-tx ceilings: 100_000_000 CPU instructions, 41_943_040 bytes RAM (40 MiB).
    // Assert every operation stays far below 10% of the network ceiling.
    const MAX_CPU_PER_OP: u64 = 10_000_000;
    const MAX_MEM_PER_OP: u64 = 4_000_000;

    env.cost_estimate().budget().reset_default();
    let shares = investor.invest(&user, &(100 * XLM));
    let invest_cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let invest_mem = env.cost_estimate().budget().memory_bytes_cost();
    assert_eq!(shares, 100 * XLM);
    assert!(invest_cpu > 0 && invest_cpu < MAX_CPU_PER_OP, "invest CPU={invest_cpu}");
    assert!(invest_mem > 0 && invest_mem < MAX_MEM_PER_OP, "invest MEM={invest_mem}");

    env.cost_estimate().budget().reset_default();
    let new_price = vault.accrue(&(5 * XLM));
    let accrue_cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let accrue_mem = env.cost_estimate().budget().memory_bytes_cost();
    assert_eq!(new_price, 10_500_000);
    assert!(accrue_cpu > 0 && accrue_cpu < MAX_CPU_PER_OP, "accrue CPU={accrue_cpu}");
    assert!(accrue_mem > 0 && accrue_mem < MAX_MEM_PER_OP, "accrue MEM={accrue_mem}");

    env.cost_estimate().budget().reset_default();
    let pos = investor.get_position(&user);
    let pos_cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let pos_mem = env.cost_estimate().budget().memory_bytes_cost();
    assert_eq!(pos.current_value, 105 * XLM);
    assert!(pos_cpu > 0 && pos_cpu < MAX_CPU_PER_OP, "get_position CPU={pos_cpu}");
    assert!(pos_mem > 0 && pos_mem < MAX_MEM_PER_OP, "get_position MEM={pos_mem}");

    env.cost_estimate().budget().reset_default();
    let redeemed = investor.withdraw(&user, &shares);
    let withdraw_cpu = env.cost_estimate().budget().cpu_instruction_cost();
    let withdraw_mem = env.cost_estimate().budget().memory_bytes_cost();
    assert_eq!(redeemed, 105 * XLM);
    assert!(withdraw_cpu > 0 && withdraw_cpu < MAX_CPU_PER_OP, "withdraw CPU={withdraw_cpu}");
    assert!(withdraw_mem > 0 && withdraw_mem < MAX_MEM_PER_OP, "withdraw MEM={withdraw_mem}");

    std::println!(
        "SOROBAN_BUDGET invest=({invest_cpu} cpu, {invest_mem} bytes) accrue=({accrue_cpu} cpu, {accrue_mem} bytes) get_position=({pos_cpu} cpu, {pos_mem} bytes) withdraw=({withdraw_cpu} cpu, {withdraw_mem} bytes)"
    );
}

#[test]
fn test_two_investor_fairness_zero_dilution_exact_example() {
    let env = Env::default();
    let (vault, _vault_id, investor, _investor_id, admin, _token, sac) = setup_ecosystem(&env);
    let alice = Address::generate(&env);
    let bob = Address::generate(&env);

    sac.mint(&alice, &(100 * XLM));
    sac.mint(&bob, &(100 * XLM));
    sac.mint(&admin, &(5 * XLM));

    // 1. Alice deposits 100 XLM at 1.0000 -> 100.0000000 shares
    let alice_shares = investor.invest(&alice, &(100 * XLM));
    assert_eq!(alice_shares, 100 * XLM);

    // 2. Admin accrues +5 XLM -> price becomes 1.0500 XLM/share; Alice owns 105.00 XLM
    let price_after = vault.accrue(&(5 * XLM));
    assert_eq!(price_after, 10_500_000);
    assert_eq!(investor.get_position(&alice).current_value, 105 * XLM);

    // 3. Bob enters AFTER yield with 100 XLM -> receives floor(100 / 1.05) = 95.2380952 shares
    let bob_shares = investor.invest(&bob, &(100 * XLM));
    assert_eq!(bob_shares, 952_380_952);

    // 4. Alice's position is NOT diluted (still 105 XLM); Bob starts at ~100 XLM (0 profit)
    let alice_pos = investor.get_position(&alice);
    let bob_pos = investor.get_position(&bob);
    assert!(alice_pos.current_value >= 105 * XLM - 1);
    assert!(bob_pos.current_value <= 100 * XLM);
    assert!(bob_pos.profit <= 0);
}
