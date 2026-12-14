#![no_std]

pub mod types;

use soroban_sdk::{contract, contractevent, contractimpl, token, Address, Env};

use crate::types::{
    VaultDataKey, VaultError, VaultState, DAY_IN_LEDGERS, INSTANCE_TTL_EXTEND,
    INSTANCE_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND, PERSISTENT_TTL_THRESHOLD, PRICE_SCALE,
};

#[contractevent]
pub struct Deposited {
    #[topic]
    pub account: Address,
    pub assets: i128,
    pub shares: i128,
    pub price_per_share: i128,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub account: Address,
    pub shares: i128,
    pub assets: i128,
    pub price_per_share: i128,
}

#[contractevent]
pub struct YieldAccrued {
    #[topic]
    pub admin: Address,
    pub yield_amount: i128,
    pub new_total_assets: i128,
    pub new_price_per_share: i128,
    pub estimated_apy_bps: u32,
}

#[contractevent]
pub struct PauseUpdated {
    #[topic]
    pub admin: Address,
    pub paused: bool,
}

fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(INSTANCE_TTL_THRESHOLD, INSTANCE_TTL_EXTEND);
}

fn read_admin(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&VaultDataKey::Admin)
        .expect("vault initialized")
}

fn read_token(env: &Env) -> Address {
    env.storage()
        .instance()
        .get(&VaultDataKey::Token)
        .expect("vault initialized")
}

fn read_i128(env: &Env, key: &VaultDataKey) -> i128 {
    env.storage().instance().get(key).unwrap_or(0)
}

fn read_u32(env: &Env, key: &VaultDataKey) -> u32 {
    env.storage().instance().get(key).unwrap_or(0)
}

fn read_paused(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&VaultDataKey::Paused)
        .unwrap_or(false)
}

fn read_shares(env: &Env, account: &Address) -> i128 {
    let key = VaultDataKey::Shares(account.clone());
    env.storage().persistent().get(&key).unwrap_or(0)
}

fn write_shares(env: &Env, account: &Address, amount: i128) {
    let key = VaultDataKey::Shares(account.clone());
    env.storage().persistent().set(&key, &amount);
    env.storage()
        .persistent()
        .extend_ttl(&key, PERSISTENT_TTL_THRESHOLD, PERSISTENT_TTL_EXTEND);
}

fn compute_price_per_share(total_assets: i128, total_shares: i128) -> i128 {
    if total_shares <= 0 || total_assets <= 0 {
        return PRICE_SCALE;
    }
    total_assets
        .saturating_mul(PRICE_SCALE)
        .checked_div(total_shares)
        .unwrap_or(PRICE_SCALE)
}

/// Computes an honest, bounded estimated APY in basis points (`100 bps = 1.00%`).
/// - Returns `0` before the first `accrue()`.
/// - Once `accrue()` has run, annualizes realized share-price appreciation:
///   - If the vault has been active for >= 1 day, uses `(realized_bps * 365) / elapsed_days`.
///   - During same-day Testnet simulations, treats each `accrue` event as a monthly cycle (`* 12 / accrue_count`),
///     capped at `50_000 bps` (500.00%).
fn compute_estimated_apy_bps(
    price_per_share: i128,
    accrue_count: u32,
    created_ledger: u32,
    now_ledger: u32,
) -> u32 {
    if accrue_count == 0 || price_per_share <= PRICE_SCALE {
        return 0;
    }
    let gain = price_per_share.saturating_sub(PRICE_SCALE);
    let realized_bps = gain
        .saturating_mul(10_000)
        .checked_div(PRICE_SCALE)
        .unwrap_or(0);

    let elapsed_ledgers = now_ledger.saturating_sub(created_ledger);
    let elapsed_days = elapsed_ledgers / DAY_IN_LEDGERS;

    let annualized = if elapsed_days >= 1 {
        realized_bps
            .saturating_mul(365)
            .checked_div(elapsed_days as i128)
            .unwrap_or(0)
    } else {
        realized_bps
            .saturating_mul(12)
            .checked_div(accrue_count as i128)
            .unwrap_or(0)
    };

    if annualized > 50_000 {
        50_000
    } else if annualized < 0 {
        0
    } else {
        annualized as u32
    }
}

#[contract]
pub struct BovedaVaultContract;

#[contractimpl]
impl BovedaVaultContract {
    /// Initializes the vault atomically at deploy time with an `admin` (authorized to call `accrue`)
    /// and the underlying SEP-41 / SAC `token` (Native XLM on Stellar Testnet).
    pub fn __constructor(env: Env, admin: Address, token: Address) {
        let now = env.ledger().sequence();
        env.storage().instance().set(&VaultDataKey::Admin, &admin);
        env.storage().instance().set(&VaultDataKey::Token, &token);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalAssets, &0i128);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalShares, &0i128);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalYieldAccrued, &0i128);
        env.storage()
            .instance()
            .set(&VaultDataKey::AccrueCount, &0u32);
        env.storage()
            .instance()
            .set(&VaultDataKey::CreatedLedger, &now);
        env.storage()
            .instance()
            .set(&VaultDataKey::LastAccrueLedger, &0u32);
        env.storage().instance().set(&VaultDataKey::Paused, &false);
        bump_instance(&env);
    }

    /// Deposits `amount` of underlying tokens into the vault and mints proportional shares.
    /// First deposit mints 1:1 shares at price `1.0000000`.
    pub fn deposit(env: Env, from: Address, amount: i128) -> Result<i128, VaultError> {
        from.require_auth();
        bump_instance(&env);

        if read_paused(&env) {
            return Err(VaultError::VaultPaused);
        }
        if amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);

        let shares = if total_shares == 0 || total_assets == 0 {
            amount
        } else {
            let num = amount
                .checked_mul(total_shares)
                .ok_or(VaultError::MathOverflow)?;
            num.checked_div(total_assets)
                .ok_or(VaultError::MathOverflow)?
        };

        if shares <= 0 {
            return Err(VaultError::ZeroSharesMinted);
        }

        let token_addr = read_token(&env);
        token::Client::new(&env, &token_addr).transfer(
            &from,
            &env.current_contract_address(),
            &amount,
        );

        let new_total_assets = total_assets
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;
        let new_total_shares = total_shares
            .checked_add(shares)
            .ok_or(VaultError::MathOverflow)?;
        let prev_user_shares = read_shares(&env, &from);
        let new_user_shares = prev_user_shares
            .checked_add(shares)
            .ok_or(VaultError::MathOverflow)?;

        env.storage()
            .instance()
            .set(&VaultDataKey::TotalAssets, &new_total_assets);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalShares, &new_total_shares);
        write_shares(&env, &from, new_user_shares);

        let pps = compute_price_per_share(new_total_assets, new_total_shares);
        Deposited {
            account: from,
            assets: amount,
            shares,
            price_per_share: pps,
        }
        .publish(&env);

        Ok(shares)
    }

    /// Burns `shares` belonging to `from` and transfers the proportional underlying assets
    /// (principal + accrued yield) back to `from`.
    pub fn withdraw(env: Env, from: Address, shares: i128) -> Result<i128, VaultError> {
        from.require_auth();
        bump_instance(&env);

        if shares <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let user_shares = read_shares(&env, &from);
        if user_shares < shares {
            return Err(VaultError::InsufficientShares);
        }

        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);
        if total_shares <= 0 {
            return Err(VaultError::NoActiveShares);
        }

        let assets_out = shares
            .checked_mul(total_assets)
            .ok_or(VaultError::MathOverflow)?
            .checked_div(total_shares)
            .ok_or(VaultError::MathOverflow)?;

        if assets_out <= 0 {
            return Err(VaultError::ZeroAssetsOut);
        }

        let new_user_shares = user_shares - shares;
        let new_total_shares = total_shares - shares;
        let new_total_assets = total_assets - assets_out;

        write_shares(&env, &from, new_user_shares);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalShares, &new_total_shares);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalAssets, &new_total_assets);

        let token_addr = read_token(&env);
        token::Client::new(&env, &token_addr).transfer(
            &env.current_contract_address(),
            &from,
            &assets_out,
        );

        let pps = compute_price_per_share(new_total_assets, new_total_shares);
        Withdrawn {
            account: from,
            shares,
            assets: assets_out,
            price_per_share: pps,
        }
        .publish(&env);

        Ok(assets_out)
    }

    /// Admin-only function that simulates yield generation by injecting `yield_amount`
    /// real tokens into the vault without minting new shares, increasing `price_per_share`.
    /// Example: 100 deposited -> 100 shares @ 1.00; `accrue(5)` -> 105 assets / 100 shares = 1.05.
    pub fn accrue(env: Env, yield_amount: i128) -> Result<i128, VaultError> {
        let admin = read_admin(&env);
        admin.require_auth();
        bump_instance(&env);

        if yield_amount <= 0 {
            return Err(VaultError::InvalidAmount);
        }

        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);
        if total_shares <= 0 {
            return Err(VaultError::NoActiveShares);
        }

        let token_addr = read_token(&env);
        token::Client::new(&env, &token_addr).transfer(
            &admin,
            &env.current_contract_address(),
            &yield_amount,
        );

        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let new_total_assets = total_assets
            .checked_add(yield_amount)
            .ok_or(VaultError::MathOverflow)?;
        let total_yield = read_i128(&env, &VaultDataKey::TotalYieldAccrued)
            .checked_add(yield_amount)
            .ok_or(VaultError::MathOverflow)?;
        let accrue_count = read_u32(&env, &VaultDataKey::AccrueCount).saturating_add(1);
        let now = env.ledger().sequence();

        env.storage()
            .instance()
            .set(&VaultDataKey::TotalAssets, &new_total_assets);
        env.storage()
            .instance()
            .set(&VaultDataKey::TotalYieldAccrued, &total_yield);
        env.storage()
            .instance()
            .set(&VaultDataKey::AccrueCount, &accrue_count);
        env.storage()
            .instance()
            .set(&VaultDataKey::LastAccrueLedger, &now);

        let new_pps = compute_price_per_share(new_total_assets, total_shares);
        let created = read_u32(&env, &VaultDataKey::CreatedLedger);
        let apy_bps = compute_estimated_apy_bps(new_pps, accrue_count, created, now);

        YieldAccrued {
            admin,
            yield_amount,
            new_total_assets,
            new_price_per_share: new_pps,
            estimated_apy_bps: apy_bps,
        }
        .publish(&env);

        Ok(new_pps)
    }

    /// Admin-only emergency pause toggle for new deposits (withdrawals always remain open!).
    pub fn set_paused(env: Env, paused: bool) {
        let admin = read_admin(&env);
        admin.require_auth();
        bump_instance(&env);
        env.storage().instance().set(&VaultDataKey::Paused, &paused);
        PauseUpdated { admin, paused }.publish(&env);
    }

    /// Returns the share balance of `account`.
    pub fn shares_of(env: Env, account: Address) -> i128 {
        read_shares(&env, &account)
    }

    /// Returns current price per share scaled by `PRICE_SCALE` (`10_000_000 = 1.0000000`).
    pub fn price_per_share(env: Env) -> i128 {
        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);
        compute_price_per_share(total_assets, total_shares)
    }

    /// Converts a share balance into its current underlying asset value.
    pub fn convert_to_assets(env: Env, shares: i128) -> i128 {
        if shares <= 0 {
            return 0;
        }
        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);
        if total_shares <= 0 {
            return 0;
        }
        shares
            .saturating_mul(total_assets)
            .checked_div(total_shares)
            .unwrap_or(0)
    }

    /// Returns full read-only vault telemetry including price per share and estimated APY.
    pub fn get_vault_state(env: Env) -> VaultState {
        let total_assets = read_i128(&env, &VaultDataKey::TotalAssets);
        let total_shares = read_i128(&env, &VaultDataKey::TotalShares);
        let pps = compute_price_per_share(total_assets, total_shares);
        let accrue_count = read_u32(&env, &VaultDataKey::AccrueCount);
        let created = read_u32(&env, &VaultDataKey::CreatedLedger);
        let now = env.ledger().sequence();

        VaultState {
            admin: read_admin(&env),
            token: read_token(&env),
            total_assets,
            total_shares,
            price_per_share: pps,
            total_yield_accrued: read_i128(&env, &VaultDataKey::TotalYieldAccrued),
            accrue_count,
            estimated_apy_bps: compute_estimated_apy_bps(pps, accrue_count, created, now),
            paused: read_paused(&env),
            created_ledger: created,
            last_accrue_ledger: read_u32(&env, &VaultDataKey::LastAccrueLedger),
        }
    }
}

#[cfg(test)]
mod test;
