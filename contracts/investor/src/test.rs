use soroban_sdk::{testutils::Address as _, token, Address, Env};

use boveda_vault::{BovedaVaultContract, BovedaVaultContractClient};

use crate::{BovedaInvestorContract, BovedaInvestorContractClient, InvestorError};

const XLM: i128 = 10_000_000;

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
fn test_invest_accrue_position_grows_and_withdraw_with_profit() {
    let env = Env::default();
    let (vault, vault_id, investor, investor_id, admin, token, sac) = setup_ecosystem(&env);
    let user = Address::generate(&env);

    sac.mint(&user, &(100 * XLM));
    sac.mint(&admin, &(50 * XLM));

    // 1. User invests 100 XLM through the Investor contract -> cross-contract deposit into Vault
    let shares = investor.invest(&user, &(100 * XLM));
    assert_eq!(shares, 100 * XLM);
    assert_eq!(investor.get_investor_count(), 1);

    let pos_before = investor.get_position(&user);
    assert_eq!(pos_before.shares, 100 * XLM);
    assert_eq!(pos_before.current_value, 100 * XLM);
    assert_eq!(pos_before.profit, 0);
    assert_eq!(pos_before.price_per_share, 10_000_000); // 1.00
    assert_eq!(pos_before.estimated_apy_bps, 0);

    // 2. Admin calls vault.accrue(5 XLM) -> price rises to 1.05 and user position rises to 105!
    vault.accrue(&(5 * XLM));

    let pos_after = investor.get_position(&user);
    assert_eq!(pos_after.shares, 100 * XLM);
    assert_eq!(pos_after.price_per_share, 10_500_000); // 1.05
    assert_eq!(pos_after.current_value, 105 * XLM);
    assert_eq!(pos_after.profit, 5 * XLM);
    assert_eq!(pos_after.estimated_apy_bps, 6_000); // 60.00% estimated APY
    assert_eq!(pos_after.investor_vault_shares, 100 * XLM);
    assert_eq!(pos_after.vault_total_assets, 105 * XLM);

    // 3. Partial withdrawal (50 shares = 52.50 XLM), then remaining 50 shares = 52.50 XLM
    let first_out = investor.withdraw(&user, &(50 * XLM));
    assert_eq!(first_out, 52_500_000 * 10); // 52.5 XLM
    let second_out = investor.withdraw(&user, &(50 * XLM));
    assert_eq!(second_out, 52_500_000 * 10); // 52.5 XLM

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

    // 1. Invalid zero / negative investment rejected cleanly
    assert_eq!(
        investor.try_invest(&user, &0),
        Err(Ok(InvestorError::InvalidAmount))
    );
    assert_eq!(
        investor.try_invest(&user, &-10),
        Err(Ok(InvestorError::InvalidAmount))
    );

    // 2. Pause Vault -> Investor's `try_deposit` catches VaultError::VaultPaused,
    // returns InvestorError::VaultDepositFailed, and rolls back user's token transfer atomically!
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

    // 3. Unpause, invest 40 XLM, then try to withdraw more shares than owned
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

    // Admin accrues 30 XLM (+10% on 300 XLM TVL -> price = 1.10)
    vault.accrue(&(30 * XLM));

    let pos_alice = investor.get_position(&alice);
    let pos_bob = investor.get_position(&bob);
    assert_eq!(pos_alice.current_value, 110 * XLM);
    assert_eq!(pos_alice.profit, 10 * XLM);
    assert_eq!(pos_bob.current_value, 220 * XLM);
    assert_eq!(pos_bob.profit, 20 * XLM);
    assert_eq!(token.balance(&vault_id), 330 * XLM);
}
