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
export const DEMO_VIDEO_YOUTUBE_ID = "-8yRqiSiLhE";
export const DEMO_VIDEO_URL = `https://youtu.be/${DEMO_VIDEO_YOUTUBE_ID}`;
export const DEMO_VIDEO_EMBED_URL = `https://www.youtube-nocookie.com/embed/${DEMO_VIDEO_YOUTUBE_ID}?autoplay=1&rel=0`;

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
  priceAfterScaled?: bigint;
}

export interface PriceHistoryPoint {
  label: string;
  priceScaled: bigint;
  ledger?: number;
}

export interface TradeValidationResult {
  valid: boolean;
  reason: string | null;
}

export interface SolvencyStatus {
  verified: boolean;
  solvent: boolean;
  ratioPct: number;
  sacBalanceStroops: bigint | null;
}

export type TryScenarioId = "invalid_amount" | "insufficient_shares" | "non_admin_accrue";

export interface TrySimulationResult {
  scenario: TryScenarioId;
  method: string;
  expectedCode: string;
  rawError: string;
  friendlyMessage: string;
  passedAsExpected: boolean;
  latencyMs: number;
  telemetry?: SorobanRpcTelemetry;
}

export interface VaultComposition {
  principalStroops: bigint;
  yieldStroops: bigint;
  principalPct: number;
  yieldPct: number;
  userPoolSharePct: number;
}

export interface PostTradePreview {
  currentPositionStroops: bigint;
  nextPositionStroops: bigint;
  deltaStroops: bigint;
  nextSharesStroops: bigint;
}

export type ActivityFilter = "all" | "yield" | "trades";

export type TxPhase = "simulating" | "signing" | "confirming";

export interface ApyProjectionHorizon {
  days: number;
  label: string;
  projectedValueStroops: bigint;
  profitStroops: bigint;
}

export interface SorobanRpcTelemetry {
  method: string;
  latestLedger: number | null;
  minResourceFeeStroops: bigint | null;
  cpuInstructions: number | null;
  readOnlyKeys: number;
  readWriteKeys: number;
  authEntryCount: number;
  diagnosticEventCount: number;
  latencyMs: number;
}

export interface MultiInvestorFairness {
  depositEachStroops: bigint;
  yieldStroops: bigint;
  priceBeforeScaled: bigint;
  priceAfterScaled: bigint;
  aliceSharesStroops: bigint;
  bobSharesStroops: bigint;
  aliceValueBeforeBob: bigint;
  aliceValueAfterBob: bigint;
  bobValueAfterBob: bigint;
  aliceProfitStroops: bigint;
  bobProfitStroops: bigint;
  dilutionStroops: bigint;
}

export interface JudgeChecklistStatus {
  walletReady: boolean;
  tradedOnChain: boolean;
  verifiedMechanism: boolean;
  completedCount: number;
  totalCount: number;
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
  return stroopsToXlm(stroops).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function shortenAddress(address: string, head = 6, tail = 5): string {
  if (!address || address.length <= head + tail + 3) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function isValidStellarAddress(address: string): boolean {
  return /^G[A-Z2-7]{55}$/.test(address.trim());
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

export const INITIAL_TESTNET_VAULT_STATE: RawVaultState = {
  admin: DEMO_ADMIN_ADDRESS,
  token: NATIVE_XLM_SAC_ID,
  total_assets: 1_050_000_000n,
  total_shares: 1_000_000_000n,
  price_per_share: 10_500_000n,
  total_yield_accrued: 50_000_000n,
  accrue_count: 1,
  estimated_apy_bps: 6000,
  paused: false,
  created_ledger: 1_482_000,
  last_accrue_ledger: 1_482_041,
};

export const INITIAL_TESTNET_POSITION: RawPositionReport = {
  user: DEMO_ADMIN_ADDRESS,
  vault: VAULT_CONTRACT_ID,
  shares: 1_000_000_000n,
  total_deposited: 1_000_000_000n,
  total_withdrawn: 0n,
  current_value: 1_050_000_000n,
  profit: 50_000_000n,
  price_per_share: 10_500_000n,
  estimated_apy_bps: 6000,
  vault_total_assets: 1_050_000_000n,
  vault_total_shares: 1_000_000_000n,
  vault_total_yield: 50_000_000n,
  investor_vault_shares: 1_000_000_000n,
  vault_paused: false,
};

export const INITIAL_TESTNET_EVENTS: VaultActivityEvent[] = [
  {
    id: "verified-accrue-5",
    ledger: 1_482_041,
    source: "vault",
    kind: "accrue",
    headline: "accrue(+5.00 XLM)",
    detail: "Precio por share: 1.0500 XLM, APY 60.00%",
    txHash: "501ac033253fd1312578fda7989926591c286230e787b9759e7b2b7938a97d2b",
    priceAfterScaled: 10_500_000n,
  },
  {
    id: "verified-invest-100",
    ledger: 1_482_018,
    source: "investor",
    kind: "invest",
    headline: "GCJLY…5UKS invirtió 100.00 XLM",
    detail: "+100.00 shares a 1.0000 XLM/share",
    txHash: "8846ee818c32fae6ff1974a8236c4f5f175cf6ef4e2436597b02309413890df7",
  },
];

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
        totalShares > 0n
          ? (totalAssets * BigInt(PRICE_SCALE)) / totalShares
          : BigInt(PRICE_SCALE),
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

/**
 * Builds the chronological share-price history for the live Yield Curve chart
 * from on-chain `yield_accrued` events plus the live `currentPriceScaled`.
 */
export function buildPriceHistory(
  events: VaultActivityEvent[],
  currentPriceScaled: bigint
): PriceHistoryPoint[] {
  const points: PriceHistoryPoint[] = [
    { label: "Depósito", priceScaled: BigInt(PRICE_SCALE) },
  ];

  const accruePoints = events
    .filter(
      (ev): ev is VaultActivityEvent & { priceAfterScaled: bigint } =>
        ev.kind === "accrue" &&
        typeof ev.priceAfterScaled === "bigint" &&
        ev.priceAfterScaled > 0n
    )
    .slice()
    .sort((a, b) => a.ledger - b.ledger);

  for (const ev of accruePoints) {
    const prev = points[points.length - 1];
    if (prev && prev.priceScaled === ev.priceAfterScaled && prev.ledger === ev.ledger) {
      continue;
    }
    points.push({
      label: ev.headline,
      priceScaled: ev.priceAfterScaled,
      ledger: ev.ledger,
    });
  }

  const last = points[points.length - 1];
  if (points.length === 1 || last.priceScaled !== currentPriceScaled) {
    points.push({
      label: "Actual",
      priceScaled: currentPriceScaled,
    });
  } else {
    points[points.length - 1] = {
      ...last,
      label: "Actual",
    };
  }

  return points;
}

/**
 * Compares the live Native XLM SAC balance of the Vault contract against `vault.total_assets`
 * to prove on-chain solvency directly from the token contract.
 */
export function computeSolvencyStatus(
  sacBalanceStroops: bigint | null,
  totalAssetsStroops: bigint
): SolvencyStatus {
  if (sacBalanceStroops === null) {
    return {
      verified: false,
      solvent: true,
      ratioPct: 100,
      sacBalanceStroops: null,
    };
  }
  if (totalAssetsStroops <= 0n) {
    return {
      verified: true,
      solvent: sacBalanceStroops >= 0n,
      ratioPct: 100,
      sacBalanceStroops,
    };
  }
  const ratioBps = (sacBalanceStroops * 10_000n) / totalAssetsStroops;
  const ratioPct = Number(ratioBps) / 100;
  return {
    verified: true,
    solvent: sacBalanceStroops >= totalAssetsStroops,
    ratioPct: Number.isFinite(ratioPct) ? ratioPct : 100,
    sacBalanceStroops,
  };
}

/**
 * Validates Invest / Withdraw input before opening the user's wallet signer.
 */
export function validateTradeInput(params: {
  mode: "invest" | "withdraw";
  rawInput: string;
  walletConnected: boolean;
  walletBalanceXlm: number | null;
  userSharesStroops: bigint;
  vaultPaused: boolean;
  estimatedOutputStroops: bigint;
}): TradeValidationResult {
  const {
    mode,
    rawInput,
    walletConnected,
    walletBalanceXlm,
    userSharesStroops,
    vaultPaused,
    estimatedOutputStroops,
  } = params;

  if (mode === "invest" && vaultPaused) {
    return {
      valid: false,
      reason: "La bóveda está pausada temporalmente para nuevos depósitos.",
    };
  }

  const parsed = Number.parseFloat(rawInput);
  if (!rawInput.trim() || !Number.isFinite(parsed) || parsed <= 0) {
    return {
      valid: false,
      reason: "Ingresá un monto mayor a 0.",
    };
  }

  if (walletConnected) {
    if (mode === "invest") {
      if (walletBalanceXlm !== null && parsed > Math.max(0, walletBalanceXlm - 1)) {
        return {
          valid: false,
          reason:
            walletBalanceXlm < 1
              ? "Saldo insuficiente en Testnet. Usá Fondear XLM para recibir fondos de prueba."
              : `Saldo insuficiente. Reservá al menos 1 XLM para tarifas (máx. ${(walletBalanceXlm - 1).toFixed(2)} XLM).`,
        };
      }
      if (estimatedOutputStroops <= 0n) {
        return {
          valid: false,
          reason: "El monto es demasiado pequeño para emitir shares al precio actual.",
        };
      }
    } else {
      const requestedStroops = xlmToStroops(parsed);
      if (requestedStroops > userSharesStroops) {
        return {
          valid: false,
          reason: `Excede tus shares disponibles (${formatXlm(userSharesStroops, 4)} shares).`,
        };
      }
      if (estimatedOutputStroops <= 0n) {
        return {
          valid: false,
          reason: "La cantidad de shares es demasiado pequeña para retirar.",
        };
      }
    }
  }

  return { valid: true, reason: null };
}

/**
 * Splits Vault TVL into Principal vs. Accrued Yield and computes the user's exact pool ownership %.
 */
export function computeVaultComposition(
  totalAssetsStroops: bigint,
  totalYieldAccruedStroops: bigint,
  userSharesStroops: bigint,
  totalSharesStroops: bigint
): VaultComposition {
  const safeAssets = totalAssetsStroops > 0n ? totalAssetsStroops : 0n;
  const rawYield = totalYieldAccruedStroops > 0n ? totalYieldAccruedStroops : 0n;
  const yieldStroops = rawYield > safeAssets ? safeAssets : rawYield;
  const principalStroops = safeAssets - yieldStroops;

  let yieldPct = 0;
  let principalPct = safeAssets > 0n ? 100 : 0;
  if (safeAssets > 0n) {
    const yieldBps = (yieldStroops * 10_000n) / safeAssets;
    yieldPct = Number(yieldBps) / 100;
    principalPct = Number(10_000n - yieldBps) / 100;
  }

  let userPoolSharePct = 0;
  if (totalSharesStroops > 0n && userSharesStroops > 0n) {
    const clampedShares =
      userSharesStroops > totalSharesStroops ? totalSharesStroops : userSharesStroops;
    const shareBps = (clampedShares * 10_000n) / totalSharesStroops;
    userPoolSharePct = Number(shareBps) / 100;
  }

  return {
    principalStroops,
    yieldStroops,
    principalPct,
    yieldPct,
    userPoolSharePct,
  };
}

/**
 * Computes the user's projected position value and shares immediately after executing an order.
 */
export function computePostTradePreview(params: {
  mode: "invest" | "withdraw";
  currentPositionStroops: bigint;
  userSharesStroops: bigint;
  inputStroops: bigint;
  estimatedOutputStroops: bigint;
}): PostTradePreview {
  const {
    mode,
    currentPositionStroops,
    userSharesStroops,
    inputStroops,
    estimatedOutputStroops,
  } = params;

  if (inputStroops <= 0n || estimatedOutputStroops <= 0n) {
    return {
      currentPositionStroops,
      nextPositionStroops: currentPositionStroops,
      deltaStroops: 0n,
      nextSharesStroops: userSharesStroops,
    };
  }

  if (mode === "invest") {
    return {
      currentPositionStroops,
      nextPositionStroops: currentPositionStroops + inputStroops,
      deltaStroops: inputStroops,
      nextSharesStroops: userSharesStroops + estimatedOutputStroops,
    };
  }

  const nextPositionStroops =
    currentPositionStroops > estimatedOutputStroops
      ? currentPositionStroops - estimatedOutputStroops
      : 0n;
  const nextSharesStroops =
    userSharesStroops > inputStroops ? userSharesStroops - inputStroops : 0n;

  return {
    currentPositionStroops,
    nextPositionStroops,
    deltaStroops: nextPositionStroops - currentPositionStroops,
    nextSharesStroops,
  };
}

/**
 * Filters decoded on-chain Vault/Investor events by category.
 */
export function filterVaultEvents(
  events: VaultActivityEvent[],
  filter: ActivityFilter
): VaultActivityEvent[] {
  if (filter === "all") return events;
  if (filter === "yield") {
    return events.filter((ev) => ev.kind === "accrue");
  }
  return events.filter((ev) => ev.kind === "invest" || ev.kind === "withdraw");
}

const DEFAULT_APY_HORIZONS = [
  { days: 30, label: "30 días" },
  { days: 90, label: "90 días" },
  { days: 365, label: "1 año" },
];

/**
 * Projects future value and profit for `principalStroops` at the current Vault APY (in bps)
 * across standard time horizons (30d / 90d / 1y) using exact BigInt arithmetic.
 */
export function projectApyReturns(
  principalStroops: bigint,
  apyBps: number,
  horizons: Array<{ days: number; label: string }> = DEFAULT_APY_HORIZONS
): ApyProjectionHorizon[] {
  const safePrincipal = principalStroops > 0n ? principalStroops : 0n;
  const safeBps =
    Number.isFinite(apyBps) && apyBps > 0 ? BigInt(Math.round(apyBps)) : 0n;

  return horizons.map(({ days, label }) => {
    const safeDays = days > 0 ? BigInt(Math.round(days)) : 0n;
    const profitStroops =
      (safePrincipal * safeBps * safeDays) / (10_000n * 365n);
    return {
      days,
      label,
      projectedValueStroops: safePrincipal + profitStroops,
      profitStroops,
    };
  });
}

/**
 * Merges live RPC events with verified baseline on-chain milestones without duplicates,
 * preserving live data first and preventing old verified history from vanishing when
 * Soroban RPC's ~24h event retention window rolls over.
 */
export function mergeVaultEvents(
  liveEvents: VaultActivityEvent[],
  baselineEvents: VaultActivityEvent[],
  limit = 14
): VaultActivityEvent[] {
  const merged: VaultActivityEvent[] = [];
  const seenKeys = new Set<string>();

  const makeKey = (ev: VaultActivityEvent) =>
    ev.txHash ? `${ev.txHash.toLowerCase()}:${ev.kind}` : ev.id;

  for (const ev of [...liveEvents, ...baselineEvents]) {
    const key = makeKey(ev);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    merged.push(ev);
  }

  merged.sort((a, b) => b.ledger - a.ledger);
  return merged.slice(0, limit);
}

/**
 * Extracts and validates a Stellar public address from a URL query string (?account=G...).
 */
export function parseAccountFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search);
    const raw = params.get("account")?.trim() ?? "";
    return isValidStellarAddress(raw) ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Builds a clean, BigInt-safe JSON audit snapshot of live Testnet Vault state, SAC solvency,
 * active investor position, and recent on-chain events for 1-click export.
 */
export function buildAuditSnapshot(params: {
  account: string;
  vaultState: RawVaultState | null;
  position: RawPositionReport | null;
  solvency: SolvencyStatus;
  composition: VaultComposition;
  events: VaultActivityEvent[];
  generatedAt?: Date;
}): string {
  const {
    account,
    vaultState,
    position,
    solvency,
    composition,
    events,
    generatedAt = new Date(),
  } = params;

  const payload = {
    project: "Bóveda Pura Vida",
    network: "Stellar Soroban Testnet",
    generatedAt: generatedAt.toISOString(),
    contracts: {
      vault: VAULT_CONTRACT_ID,
      investor: INVESTOR_CONTRACT_ID,
      nativeXlmSac: NATIVE_XLM_SAC_ID,
    },
    vault: vaultState
      ? {
          admin: vaultState.admin,
          totalAssetsXlm: formatXlm(vaultState.total_assets, 7),
          totalShares: formatXlm(vaultState.total_shares, 7),
          pricePerShareXlm: formatSharePrice(vaultState.price_per_share),
          totalYieldAccruedXlm: formatXlm(vaultState.total_yield_accrued, 7),
          accrueCount: vaultState.accrue_count,
          estimatedApy: formatApyPercent(vaultState.estimated_apy_bps),
          paused: vaultState.paused,
          sacSolvency: {
            verified: solvency.verified,
            solvent: solvency.solvent,
            ratioPct: solvency.ratioPct,
            sacBalanceXlm:
              solvency.sacBalanceStroops !== null
                ? formatXlm(solvency.sacBalanceStroops, 7)
                : null,
          },
          composition: {
            principalPct: composition.principalPct,
            yieldPct: composition.yieldPct,
          },
        }
      : null,
    account: {
      address: account,
      shares: position ? formatXlm(position.shares, 7) : "0.0000000",
      currentValueXlm: position ? formatXlm(position.current_value, 7) : "0.0000000",
      totalDepositedXlm: position ? formatXlm(position.total_deposited, 7) : "0.0000000",
      totalWithdrawnXlm: position ? formatXlm(position.total_withdrawn, 7) : "0.0000000",
      profitXlm: position ? formatXlm(position.profit, 7) : "0.0000000",
      poolSharePct: composition.userPoolSharePct,
    },
    recentEvents: events.map((ev) => ({
      id: ev.id,
      ledger: ev.ledger,
      source: ev.source,
      kind: ev.kind,
      headline: ev.headline,
      detail: ev.detail,
      txHash: ev.txHash ?? null,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Safely extracts Soroban RPC telemetry (latestLedger, minResourceFee, CPU instructions,
 * storage footprint key counts, auth entries, diagnostic events) from any simulation payload.
 */
export function extractSimulationTelemetry(
  method: string,
  simulation: unknown,
  latencyMs: number
): SorobanRpcTelemetry {
  const sim = (simulation && typeof simulation === "object"
    ? simulation
    : {}) as {
    latestLedger?: unknown;
    minResourceFee?: unknown;
    events?: unknown[];
    result?: { auth?: unknown[] };
    transactionData?: {
      getReadOnly?: () => unknown[];
      getReadWrite?: () => unknown[];
      getFootprint?: () => {
        readOnly?: unknown[] | (() => unknown[]);
        readWrite?: unknown[] | (() => unknown[]);
      };
      build?: () => {
        resources?:
          | {
              instructions?: unknown;
            }
          | (() => {
              instructions?: unknown;
            });
      };
    };
  };

  const latestLedger =
    typeof sim.latestLedger === "number" && Number.isFinite(sim.latestLedger)
      ? sim.latestLedger
      : null;

  let minResourceFeeStroops: bigint | null = null;
  if (
    typeof sim.minResourceFee === "string" ||
    typeof sim.minResourceFee === "number" ||
    typeof sim.minResourceFee === "bigint"
  ) {
    try {
      const parsed = BigInt(sim.minResourceFee);
      if (parsed >= 0n) minResourceFeeStroops = parsed;
    } catch {
      minResourceFeeStroops = null;
    }
  }

  let readOnlyKeys = 0;
  let readWriteKeys = 0;
  try {
    if (typeof sim.transactionData?.getReadOnly === "function") {
      const ro = sim.transactionData.getReadOnly();
      readOnlyKeys = Array.isArray(ro) ? ro.length : 0;
    }
    if (typeof sim.transactionData?.getReadWrite === "function") {
      const rw = sim.transactionData.getReadWrite();
      readWriteKeys = Array.isArray(rw) ? rw.length : 0;
    }
    if (readOnlyKeys === 0 && readWriteKeys === 0) {
      const fp = sim.transactionData?.getFootprint?.();
      const roVal = typeof fp?.readOnly === "function" ? fp.readOnly() : fp?.readOnly;
      const rwVal = typeof fp?.readWrite === "function" ? fp.readWrite() : fp?.readWrite;
      readOnlyKeys = Array.isArray(roVal) ? roVal.length : 0;
      readWriteKeys = Array.isArray(rwVal) ? rwVal.length : 0;
    }
  } catch {
    readOnlyKeys = 0;
    readWriteKeys = 0;
  }

  let cpuInstructions: number | null = null;
  try {
    const built = sim.transactionData?.build?.();
    const resObj =
      typeof built?.resources === "function" ? built.resources() : built?.resources;
    const rawCpu =
      typeof resObj?.instructions === "function"
        ? (resObj.instructions as () => unknown)()
        : resObj?.instructions;
    if (typeof rawCpu === "number" && Number.isFinite(rawCpu) && rawCpu > 0) {
      cpuInstructions = rawCpu;
    } else if (typeof rawCpu === "bigint" && rawCpu > 0n) {
      cpuInstructions = Number(rawCpu);
    }
  } catch {
    cpuInstructions = null;
  }

  const authEntryCount = Array.isArray(sim.result?.auth)
    ? sim.result.auth.length
    : 0;
  const diagnosticEventCount = Array.isArray(sim.events) ? sim.events.length : 0;

  return {
    method,
    latestLedger,
    minResourceFeeStroops,
    cpuInstructions,
    readOnlyKeys,
    readWriteKeys,
    authEntryCount,
    diagnosticEventCount,
    latencyMs: Math.max(0, Math.round(latencyMs)),
  };
}

export function formatResourceFeeXlm(stroops: bigint | null): string {
  if (stroops === null || stroops < 0n) return "—";
  const xlm = Number(stroops) / STROOPS_PER_XLM;
  if (xlm < 0.0001) return `${stroops.toString()} stroops`;
  return `${xlm.toFixed(5)} XLM`;
}

export function formatCpuInstructions(cpu: number | null): string {
  if (cpu === null || !Number.isFinite(cpu) || cpu <= 0) return "—";
  if (cpu >= 1_000_000) return `${(cpu / 1_000_000).toFixed(2)}M CPU`;
  if (cpu >= 1_000) return `${Math.round(cpu / 1_000)}k CPU`;
  return `${cpu} CPU`;
}

/**
 * Exact BigInt demonstration of zero-dilution multi-investor share accounting:
 * Alice enters at 1.0000 XLM/share, admin accrues `+yieldStroops`, then Bob enters
 * with the same capital at the higher share price and receives proportionally fewer shares.
 */
export function computeMultiInvestorFairness(
  yieldXlm: number,
  depositEachXlm = 100
): MultiInvestorFairness {
  const safeDepositXlm =
    Number.isFinite(depositEachXlm) && depositEachXlm > 0 ? depositEachXlm : 100;
  const safeYieldXlm =
    Number.isFinite(yieldXlm) && yieldXlm >= 0 ? yieldXlm : 5;

  const depositEachStroops = xlmToStroops(safeDepositXlm);
  const yieldStroops = safeYieldXlm > 0 ? xlmToStroops(safeYieldXlm) : 0n;
  const priceBeforeScaled = BigInt(PRICE_SCALE);

  // Step 1: Alice enters empty vault at 1:1
  const aliceSharesStroops = depositEachStroops;
  let totalAssets = depositEachStroops;
  let totalShares = aliceSharesStroops;

  // Step 2: Admin accrues yield (no new shares minted)
  totalAssets += yieldStroops;
  const priceAfterScaled =
    totalShares > 0n
      ? (totalAssets * BigInt(PRICE_SCALE)) / totalShares
      : priceBeforeScaled;
  const aliceValueBeforeBob = (aliceSharesStroops * totalAssets) / totalShares;

  // Step 3: Bob deposits the same XLM amount at the post-accrue share price (ERC-4626 floor)
  const bobSharesStroops =
    totalAssets > 0n ? (depositEachStroops * totalShares) / totalAssets : 0n;
  totalAssets += depositEachStroops;
  totalShares += bobSharesStroops;

  const aliceValueAfterBob =
    totalShares > 0n ? (aliceSharesStroops * totalAssets) / totalShares : 0n;
  const bobValueAfterBob =
    totalShares > 0n ? (bobSharesStroops * totalAssets) / totalShares : 0n;

  const dilutionStroops =
    aliceValueBeforeBob > aliceValueAfterBob
      ? aliceValueBeforeBob - aliceValueAfterBob
      : 0n;

  return {
    depositEachStroops,
    yieldStroops,
    priceBeforeScaled,
    priceAfterScaled,
    aliceSharesStroops,
    bobSharesStroops,
    aliceValueBeforeBob,
    aliceValueAfterBob,
    bobValueAfterBob,
    aliceProfitStroops: aliceValueAfterBob - depositEachStroops,
    bobProfitStroops:
      bobValueAfterBob > depositEachStroops
        ? bobValueAfterBob - depositEachStroops
        : 0n,
    dilutionStroops,
  };
}

/**
 * Formats live raw Soroban contract responses (`get_vault_state` + `get_position` + RPC telemetry)
 * into clean BigInt-safe JSON for the on-page Live RPC Inspector.
 */
export function formatRawRpcInspection(params: {
  vaultState: RawVaultState | null;
  position: RawPositionReport | null;
  telemetry: SorobanRpcTelemetry | null;
}): string {
  const { vaultState, position, telemetry } = params;
  const serializeBigInt = (_key: string, value: unknown) =>
    typeof value === "bigint" ? value.toString() : value;

  return JSON.stringify(
    {
      rpcEndpoint: TESTNET_RPC_URL,
      telemetry: telemetry
        ? {
            method: telemetry.method,
            latestLedger: telemetry.latestLedger,
            minResourceFeeStroops: telemetry.minResourceFeeStroops?.toString() ?? null,
            cpuInstructions: telemetry.cpuInstructions,
            footprint: {
              readOnlyKeys: telemetry.readOnlyKeys,
              readWriteKeys: telemetry.readWriteKeys,
            },
            authEntries: telemetry.authEntryCount,
            diagnosticEvents: telemetry.diagnosticEventCount,
            latencyMs: telemetry.latencyMs,
          }
        : null,
      "vault.get_vault_state()": vaultState,
      "investor.get_position(account)": position,
    },
    serializeBigInt,
    2
  );
}

/**
 * Computes completion progress for the interactive 3-step evaluator guide.
 */
export function computeJudgeChecklistStatus(params: {
  walletReady: boolean;
  tradedOnChain: boolean;
  verifiedMechanism: boolean;
}): JudgeChecklistStatus {
  const completedCount =
    (params.walletReady ? 1 : 0) +
    (params.tradedOnChain ? 1 : 0) +
    (params.verifiedMechanism ? 1 : 0);
  return {
    walletReady: params.walletReady,
    tradedOnChain: params.tradedOnChain,
    verifiedMechanism: params.verifiedMechanism,
    completedCount,
    totalCount: 3,
  };
}
