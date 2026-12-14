use soroban_sdk::{contractclient, contracttype, Address, Env};

/// Mirrors `BovedaVaultContract::VaultState` for decoupled cross-contract reads.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultStateView {
    pub admin: Address,
    pub token: Address,
    pub total_assets: i128,
    pub total_shares: i128,
    pub price_per_share: i128,
    pub total_yield_accrued: i128,
    pub accrue_count: u32,
    pub estimated_apy_bps: u32,
    pub paused: bool,
    pub created_ledger: u32,
    pub last_accrue_ledger: u32,
}

/// Typed Soroban cross-contract client generated via `#[contractclient]` so `BovedaInvestorContract`
/// can invoke the Vault with full `try_*` error handling without importing the Vault crate.
#[contractclient(name = "VaultClient")]
pub trait VaultInterface {
    fn deposit(env: Env, from: Address, amount: i128) -> i128;
    fn withdraw(env: Env, from: Address, shares: i128) -> i128;
    fn shares_of(env: Env, account: Address) -> i128;
    fn price_per_share(env: Env) -> i128;
    fn convert_to_assets(env: Env, shares: i128) -> i128;
    fn get_vault_state(env: Env) -> VaultStateView;
}
