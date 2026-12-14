export const VAULT_CONTRACT_ID =
  "CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ";
export const INVESTOR_CONTRACT_ID =
  "CD3WCUSJN5TU5KZUXFNOZ6BMTZRDNA45CMMJV2ZJBP4ZTFC3XVMYO7VL";
export const NATIVE_XLM_SAC_ID =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
export const DEMO_ADMIN_ADDRESS =
  "GCJLYYUL76PUNEYTUMAQHDUHZQEVGUDODZVDE2H6ZFN3KWH4OCUQ5UKS";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";
export const TESTNET_HORIZON_URL = "https://horizon-testnet.stellar.org";
export const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
export const STROOPS_PER_XLM = 10_000_000;
export const PRICE_SCALE = 10_000_000;

export const VAULT_EXPERT_URL = `https://stellar.expert/explorer/testnet/contract/${VAULT_CONTRACT_ID}`;
export const INVESTOR_EXPERT_URL = `https://stellar.expert/explorer/testnet/contract/${INVESTOR_CONTRACT_ID}`;
export const VAULT_LAB_URL = `https://lab.stellar.org/r/testnet/contract/${VAULT_CONTRACT_ID}`;
export const INVESTOR_LAB_URL = `https://lab.stellar.org/r/testnet/contract/${INVESTOR_CONTRACT_ID}`;

export interface RawVaultState {
  admin: string;
  token: string;
  total_assets: bigint;
  total_shares: bigint;
  price_per_share: bigint;
  total_yield_accrued: bigint;
  accrue_count: number;
  estimated_apy_bps: number;
  paused: boolean;
  created_ledger: number;
  last_accrue_ledger: number;
}

export interface RawPositionReport {
  user: string;
  vault: string;
  shares: bigint;
  total_deposited: bigint;
  total_withdrawn: bigint;
  current_value: bigint;
  profit: bigint;
  price_per_share: bigint;
  estimated_apy_bps: number;
  vault_total_assets: bigint;
  vault_total_shares: bigint;
  vault_total_yield: bigint;
  investor_vault_shares: bigint;
  vault_paused: boolean;
}

export interface VaultActivityEvent {
  id: string;
  ledger: number;
  source: "vault" | "investor";
  kind: "invest" | "withdraw" | "accrue" | "pause";
  headline: string;
  detail: string;
  txHash?: string;
}

export function stroopsToXlm(stroops: bigint | number): number {
  return Number(stroops) / STROOPS_PER_XLM;
}

export function xlmToStroops(xlm: number): bigint {
  if (!Number.isFinite(xlm) || xlm <= 0) {
    throw new Error("El monto debe ser mayor que 0.");
  }
  return BigInt(Math.round(xlm * STROOPS_PER_XLM));
}

export function formatSharePrice(priceScaled: bigint | number): string {
  return (Number(priceScaled) / PRICE_SCALE).toFixed(4);
}

export function formatApyPercent(apyBps: number): string {
  return `${(apyBps / 100).toFixed(2)}%`;
}

export function formatXlm(
  stroops: bigint | number,
  decimals = 2
): string {
  return stroopsToXlm(stroops).toLocaleString("es-CR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function shortenAddress(address: string, head = 6, tail = 5): string {
  if (!address || address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/**
 * Computes exact preview of shares received for a deposit amount given current vault totals.
 */
export function previewDepositShares(
  amountStroops: bigint,
  totalAssets: bigint,
  totalShares: bigint
): bigint {
  if (amountStroops <= 0n) return 0n;
  if (totalShares <= 0n || totalAssets <= 0n) return amountStroops;
  return (amountStroops * totalShares) / totalAssets;
}

/**
 * Computes exact preview of XLM assets received when burning `shares`.
 */
export function previewWithdrawAssets(
  shares: bigint,
  totalAssets: bigint,
  totalShares: bigint
): bigint {
  if (shares <= 0n || totalShares <= 0n || totalAssets <= 0n) return 0n;
  return (shares * totalAssets) / totalShares;
}

/**
 * Simulates the new share price and user position value after an admin `accrue(yieldStroops)` call.
 */
export function simulateAccrueImpact(
  userShares: bigint,
  totalAssets: bigint,
  totalShares: bigint,
  yieldStroops: bigint
): {
  nextPriceScaled: bigint;
  nextUserValue: bigint;
  userDelta: bigint;
} {
  if (totalShares <= 0n || yieldStroops <= 0n) {
    const currentVal = previewWithdrawAssets(userShares, totalAssets, totalShares);
    return {
      nextPriceScaled:
        totalShares > 0n ? (totalAssets * BigInt(PRICE_SCALE)) / totalShares : BigInt(PRICE_SCALE),
      nextUserValue: currentVal,
      userDelta: 0n,
    };
  }
  const currentVal = (userShares * totalAssets) / totalShares;
  const nextAssets = totalAssets + yieldStroops;
  const nextPriceScaled = (nextAssets * BigInt(PRICE_SCALE)) / totalShares;
  const nextUserValue = (userShares * nextAssets) / totalShares;
  return {
    nextPriceScaled,
    nextUserValue,
    userDelta: nextUserValue - currentVal,
  };
}
