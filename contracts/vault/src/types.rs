use soroban_sdk::{contracterror, contracttype, Address};

/// 7-decimal fixed-point scale matching Stellar XLM stroops (`1.0000000 = 10_000_000`).
pub const PRICE_SCALE: i128 = 10_000_000;

/// Approximate ledgers per day on Stellar (~5 seconds per ledger).
pub const DAY_IN_LEDGERS: u32 = 17_280;
pub const INSTANCE_TTL_THRESHOLD: u32 = 7 * DAY_IN_LEDGERS; // ~7 days
pub const INSTANCE_TTL_EXTEND: u32 = 30 * DAY_IN_LEDGERS; // ~30 days
pub const PERSISTENT_TTL_THRESHOLD: u32 = 30 * DAY_IN_LEDGERS; // ~30 days
pub const PERSISTENT_TTL_EXTEND: u32 = 120 * DAY_IN_LEDGERS; // ~120 days

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum VaultError {
    InvalidAmount = 1,
    InsufficientShares = 2,
    ZeroSharesMinted = 3,
    ZeroAssetsOut = 4,
    NoActiveShares = 5,
    VaultPaused = 6,
    MathOverflow = 7,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum VaultDataKey {
    Admin,
    Token,
    TotalAssets,
    TotalShares,
    TotalYieldAccrued,
    AccrueCount,
    CreatedLedger,
    LastAccrueLedger,
    Paused,
    Shares(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct VaultState {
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
