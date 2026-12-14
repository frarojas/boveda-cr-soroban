#![no_std]

pub mod vault_client;

use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractevent, contractimpl, contracttype, token, vec, Address, Env,
    IntoVal, Symbol,
};

use crate::vault_client::VaultClient;

const DAY_IN_LEDGERS: u32 = 17_280;
const INSTANCE_TTL_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS;
const INSTANCE_TTL_EXTEND: u32 = 30 * DAY_IN_LEDGERS;
const PERSISTENT_TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS;
const PERSISTENT_TTL_EXTEND: u32 = 120 * DAY_IN_LEDGERS;
const PRICE_SCALE: i128 = 10_000_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum InvestorError {
    InvalidAmount = 1,
    InsufficientPosition = 2,
    VaultDepositFailed = 3,
    VaultWithdrawFailed = 4,
    VaultReadFailed = 5,
    MathOverflow = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum InvestorDataKey {
    Vault,
    Token,
    TotalInvestedUsers,
    Position(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StoredPosition {
    pub shares: i128,
    pub total_deposited: i128,
    pub total_withdrawn: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PositionReport {
    pub user: Address,
    pub vault: Address,
    pub shares: i128,
    pub total_deposited: i128,
    pub total_withdrawn: i128,
    pub current_value: i128,
    pub profit: i128,
    pub price_per_share: i128,
    pub estimated_apy_bps: u32,
    pub vault_total_assets: i128,
    pub vault_total_shares: i128,
    pub vault_total_yield: i128,
    pub investor_vault_shares: i128,
    pub vault_paused: bool,
}

#[contractevent]
pub struct Invested {
    #[topic]
    pub user: Address,
    pub amount: i128,
    pub shares_received: i128,
    pub price_per_share: i128,
}

#[contractevent]
pub struct Redeemed {
    #[topic]
    pub user: Address,
    pub shares_burned: i128,
    pub assets_received: i128,
    pub price_per_share: i128,
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

fn read_vault(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&InvestorDataKey::Vault)
        .expect("investor initialized")
}

fn read_token(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&InvestorDataKey::Token)
        .expect("investor initialized")
}

fn read_position(env: &Env, user: &Address) -> StoredPosition {
    let key = InvestorDataKey::Position(user.clone());
    env.storage()
        .persistent()
        .get(&key)
        .unwrap_or(StoredPosition {
            shares: 0,
            total_deposited: 0,
            total_withdrawn: 0,
        })
}

fn write_position(env: &Env, user: &Address, pos: &StoredPosition) {
    let key = InvestorDataKey::Position(user.clone());
    env.storage().persistent().set(&key, pos);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

#[contract]
pub struct BovedaInvestorContract;

#[contractimpl]
impl BovedaInvestorContract {
    /// Initializes the Investor contract linked to the target `vault` and underlying `token`.
    pub fn __constructor(env: Env, vault: Address, token: Address) {
        env.storage().instance().set(&InvestorDataKey::Vault, &vault);
        env.storage().instance().set(&InvestorDataKey::Token, &token);
        env.storage()
            .instance()
            .set(&InvestorDataKey::TotalInvestedUsers, &0u32);
        bump_instance(&env);
    }

    /// Invests `amount` of tokens from `user` into the linked Vault via `#[contractclient]`
    /// and handles cross-contract errors safely with `try_deposit` and `try_price_per_share`.
    pub fn invest(env: Env, user: Address, amount: i128) -> Result<i128, InvestorError> {
        user.require_auth();
        bump_instance(&env);

        if amount <= 0 {
            return Err(InvestorError::InvalidAmount);
        }

        let token_addr = read_token(&env);
        let vault_addr = read_vault(&env);
        let self_addr = env.current_contract_address();

        // Pull tokens from user into the Investor contract, then authorize the exact
        // `token.transfer(investor -> vault, amount)` sub-invocation inside `vault.deposit`.
        token::Client::new(&env, &token_addr).transfer(&user, &self_addr, &amount);

        env.authorize_as_current_contract(vec![
            &env,
            InvokerContractAuthEntry::Contract(SubContractInvocation {
                context: ContractContext {
                    contract: token_addr.clone(),
                    fn_name: Symbol::new(&env, "transfer"),
                    args: (self_addr.clone(), vault_addr.clone(), amount).into_val(&env),
                },
                sub_invocations: vec![&env],
            }),
        ]);

        let vault = VaultClient::new(&env, &vault_addr);
        let shares_received = match vault.try_deposit(&self_addr, &amount) {
            Ok(Ok(shares)) => shares,
            _ => return Err(InvestorError::VaultDepositFailed),
        };

        let pps = match vault.try_price_per_share() {
            Ok(Ok(price)) => price,
            _ => PRICE_SCALE,
        };

        let mut pos = read_position(&env, &user);
        if pos.total_deposited == 0 {
            let count: u32 = env
                .storage()
                .instance()
                .get(&InvestorDataKey::TotalInvestedUsers)
                .unwrap_or(0);
            env.storage()
                .instance()
                .set(&InvestorDataKey::TotalInvestedUsers, &count.saturating_add(1));
        }

        pos.shares = pos
            .shares
            .checked_add(shares_received)
            .ok_or(InvestorError::MathOverflow)?;
        pos.total_deposited = pos
            .total_deposited
            .checked_add(amount)
            .ok_or(InvestorError::MathOverflow)?;
        write_position(&env, &user, &pos);

        Invested {
            user,
            amount,
            shares_received,
            price_per_share: pps,
        }
        .publish(&env);

        Ok(shares_received)
    }

    /// Withdraws `shares` from the linked Vault using `try_withdraw` and transfers the
    /// resulting assets (principal + accrued yield) directly to `user`.
    pub fn withdraw(env: Env, user: Address, shares: i128) -> Result<i128, InvestorError> {
        user.require_auth();
        bump_instance(&env);

        if shares <= 0 {
            return Err(InvestorError::InvalidAmount);
        }

        let mut pos = read_position(&env, &user);
        if pos.shares < shares {
            return Err(InvestorError::InsufficientPosition);
        }

        let vault_addr = read_vault(&env);
        let token_addr = read_token(&env);
        let self_addr = env.current_contract_address();
        let vault = VaultClient::new(&env, &vault_addr);

        let assets_received = match vault.try_withdraw(&self_addr, &shares) {
            Ok(Ok(assets)) => assets,
            _ => return Err(InvestorError::VaultWithdrawFailed),
        };

        let pps = match vault.try_price_per_share() {
            Ok(Ok(price)) => price,
            _ => PRICE_SCALE,
        };

        pos.shares -= shares;
        pos.total_withdrawn = pos
            .total_withdrawn
            .checked_add(assets_received)
            .ok_or(InvestorError::MathOverflow)?;
        write_position(&env, &user, &pos);

        token::Client::new(&env, &token_addr).transfer(&self_addr, &user, &assets_received);

        Redeemed {
            user,
            shares_burned: shares,
            assets_received,
            price_per_share: pps,
        }
        .publish(&env);

        Ok(assets_received)
    }

    /// Reads `user`'s live position, current asset value, net profit, share price, and estimated APY
    /// from the linked Vault using `try_*` cross-contract calls.
    pub fn get_position(env: Env, user: Address) -> Result<PositionReport, InvestorError> {
        let vault_addr = read_vault(&env);
        let self_addr = env.current_contract_address();
        let vault = VaultClient::new(&env, &vault_addr);
        let pos = read_position(&env, &user);

        let vault_state = match vault.try_get_vault_state() {
            Ok(Ok(state)) => state,
            _ => return Err(InvestorError::VaultReadFailed),
        };

        let pps = match vault.try_price_per_share() {
            Ok(Ok(price)) => price,
            _ => return Err(InvestorError::VaultReadFailed),
        };

        let current_value = if pos.shares > 0 {
            match vault.try_convert_to_assets(&pos.shares) {
                Ok(Ok(val)) => val,
                _ => return Err(InvestorError::VaultReadFailed),
            }
        } else {
            0
        };

        let investor_vault_shares = match vault.try_shares_of(&self_addr) {
            Ok(Ok(s)) => s,
            _ => return Err(InvestorError::VaultReadFailed),
        };

        let profit = current_value
            .saturating_add(pos.total_withdrawn)
            .saturating_sub(pos.total_deposited);

        Ok(PositionReport {
            user,
            vault: vault_addr,
            shares: pos.shares,
            total_deposited: pos.total_deposited,
            total_withdrawn: pos.total_withdrawn,
            current_value,
            profit,
            price_per_share: pps,
            estimated_apy_bps: vault_state.estimated_apy_bps,
            vault_total_assets: vault_state.total_assets,
            vault_total_shares: vault_state.total_shares,
            vault_total_yield: vault_state.total_yield_accrued,
            investor_vault_shares,
            vault_paused: vault_state.paused,
        })
    }

    /// Returns the linked Vault contract address.
    pub fn get_vault(env: Env) -> Address {
        read_vault(&env)
    }

    /// Returns total unique investors who have deposited through this contract.
    pub fn get_investor_count(env: Env) -> u32 {
        env.storage()
            .instance()
            .get(&InvestorDataKey::TotalInvestedUsers)
            .unwrap_or(0)
    }
}

#[cfg(test)]
mod test;
