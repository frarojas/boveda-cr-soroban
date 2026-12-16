import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEMO_ADMIN_ADDRESS,
  INITIAL_TESTNET_EVENTS,
  INITIAL_TESTNET_POSITION,
  INITIAL_TESTNET_VAULT_STATE,
  PRICE_SCALE,
  STROOPS_PER_XLM,
  buildAuditSnapshot,
  buildPriceHistory,
  computeJudgeChecklistStatus,
  computeMultiInvestorFairness,
  computePostTradePreview,
  computeSolvencyStatus,
  computeVaultComposition,
  extractSimulationTelemetry,
  filterVaultEvents,
  formatApyPercent,
  formatCpuInstructions,
  formatRawRpcInspection,
  formatResourceFeeXlm,
  formatSharePrice,
  formatXlm,
  isValidStellarAddress,
  mergeVaultEvents,
  parseAccountFromSearch,
  previewDepositShares,
  previewWithdrawAssets,
  projectApyReturns,
  shortenAddress,
  simulateAccrueImpact,
  stroopsToXlm,
  validateTradeInput,
  xlmToStroops,
  type VaultActivityEvent,
} from "../src/lib/bovedaMeta.ts";

describe("bovedaMeta vault math & previews", () => {
  it("matches exact prompt example: 100 XLM -> 100 shares @ 1.00 -> accrue(5) -> 1.05 -> 105 XLM", () => {
    const deposit = xlmToStroops(100);
    assert.equal(deposit, 1_000_000_000n);

    const shares = previewDepositShares(deposit, 0n, 0n);
    assert.equal(shares, 1_000_000_000n);
    assert.equal(formatSharePrice(BigInt(PRICE_SCALE)), "1.0000");

    const yieldAmount = xlmToStroops(5);
    const sim = simulateAccrueImpact(shares, deposit, shares, yieldAmount);
    assert.equal(sim.nextPriceScaled, 10_500_000n);
    assert.equal(formatSharePrice(sim.nextPriceScaled), "1.0500");
    assert.equal(sim.nextUserValue, 1_050_000_000n);
    assert.equal(sim.userDelta, 50_000_000n);

    const redeemed = previewWithdrawAssets(shares, deposit + yieldAmount, shares);
    assert.equal(redeemed, 1_050_000_000n);
    assert.equal(stroopsToXlm(redeemed), 105);
  });

  it("computes fair shares for subsequent depositors after accrue", () => {
    const totalAssets = xlmToStroops(105);
    const totalShares = xlmToStroops(100);
    const sharesBob = previewDepositShares(xlmToStroops(105), totalAssets, totalShares);
    assert.equal(sharesBob, xlmToStroops(100));

    // 100 XLM deposited at 1.05 yields floor(100 / 1.05) = 95.2380952 shares
    const sharesCarol = previewDepositShares(xlmToStroops(100), totalAssets, totalShares);
    assert.equal(sharesCarol, 952_380_952n);
  });

  it("handles dust deposits and zero/negative edge cases safely in previews", () => {
    assert.equal(previewDepositShares(0n, 100n, 100n), 0n);
    assert.equal(previewDepositShares(-5n, 100n, 100n), 0n);
    // 1 stroop at 2.00 XLM/share rounds down to 0 shares
    assert.equal(previewDepositShares(1n, xlmToStroops(200), xlmToStroops(100)), 0n);

    assert.equal(previewWithdrawAssets(0n, 100n, 100n), 0n);
    assert.equal(previewWithdrawAssets(-1n, 100n, 100n), 0n);
    assert.equal(previewWithdrawAssets(100n, 100n, 0n), 0n);
    assert.equal(previewWithdrawAssets(100n, 0n, 100n), 0n);
  });

  it("simulates accrue safely for empty vaults, zero-share users, and chained yields", () => {
    // Empty vault stays at 1.0000
    const emptySim = simulateAccrueImpact(0n, 0n, 0n, xlmToStroops(5));
    assert.equal(emptySim.nextPriceScaled, BigInt(PRICE_SCALE));
    assert.equal(emptySim.nextUserValue, 0n);
    assert.equal(emptySim.userDelta, 0n);

    // Non-empty vault where inspected user has 0 shares -> price rises, userDelta stays 0
    const zeroUserSim = simulateAccrueImpact(
      0n,
      xlmToStroops(105),
      xlmToStroops(100),
      xlmToStroops(5)
    );
    assert.equal(zeroUserSim.nextPriceScaled, 11_000_000n);
    assert.equal(zeroUserSim.nextUserValue, 0n);
    assert.equal(zeroUserSim.userDelta, 0n);

    // Zero yield leaves values unchanged
    const zeroYield = simulateAccrueImpact(
      xlmToStroops(100),
      xlmToStroops(105),
      xlmToStroops(100),
      0n
    );
    assert.equal(zeroYield.nextPriceScaled, 10_500_000n);
    assert.equal(zeroYield.userDelta, 0n);

    // Larger accrue (+25 XLM on 105/100 -> 1.3000 XLM/share, user gains +25 XLM)
    const bigYield = simulateAccrueImpact(
      xlmToStroops(100),
      xlmToStroops(105),
      xlmToStroops(100),
      xlmToStroops(25)
    );
    assert.equal(bigYield.nextPriceScaled, 13_000_000n);
    assert.equal(bigYield.nextUserValue, xlmToStroops(130));
    assert.equal(bigYield.userDelta, xlmToStroops(25));
  });

  it("validates xlmToStroops bounds and formatting helpers", () => {
    assert.throws(() => xlmToStroops(0));
    assert.throws(() => xlmToStroops(-5));
    assert.throws(() => xlmToStroops(Number.NaN));
    assert.throws(() => xlmToStroops(Number.POSITIVE_INFINITY));

    assert.equal(STROOPS_PER_XLM, 10_000_000);
    assert.equal(formatApyPercent(0), "0.00%");
    assert.equal(formatApyPercent(6000), "60.00%");
    assert.equal(formatApyPercent(1250), "12.50%");
    assert.equal(formatXlm(1_050_000_000n), "105.00");
    assert.equal(formatXlm(100_000_000_000n), "10,000.00");
    assert.equal(formatXlm(952_380_952n, 4), "95.2381");
    assert.equal(
      shortenAddress("CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ", 6, 5),
      "CA7TZB…VSTGJ"
    );
    assert.equal(shortenAddress("SHORT", 6, 5), "SHORT");
  });

  it("validates Stellar public addresses cleanly", () => {
    assert.equal(isValidStellarAddress(DEMO_ADMIN_ADDRESS), true);
    assert.equal(isValidStellarAddress(`  ${DEMO_ADMIN_ADDRESS}  `), true);
    assert.equal(isValidStellarAddress("CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ"), false);
    assert.equal(isValidStellarAddress("GSHORT"), false);
    assert.equal(isValidStellarAddress(""), false);
  });

  it("keeps verified initial Testnet snapshot internally consistent", () => {
    assert.equal(INITIAL_TESTNET_VAULT_STATE.price_per_share, 10_500_000n);
    assert.equal(INITIAL_TESTNET_POSITION.current_value, 1_050_000_000n);
    assert.equal(INITIAL_TESTNET_POSITION.profit, 50_000_000n);
    assert.equal(INITIAL_TESTNET_EVENTS[0].priceAfterScaled, 10_500_000n);
  });
});

describe("buildPriceHistory for live YieldCurveChart", () => {
  it("returns base -> actual when there are no accrue events", () => {
    const pts = buildPriceHistory([], 10_500_000n);
    assert.equal(pts.length, 2);
    assert.equal(pts[0].priceScaled, 10_000_000n);
    assert.equal(pts[1].priceScaled, 10_500_000n);
    assert.equal(pts[1].label, "Actual");
  });

  it("sorts multiple accrue events chronologically and deduplicates same-ledger points", () => {
    const events: VaultActivityEvent[] = [
      {
        id: "e3",
        ledger: 300,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+10.00 XLM)",
        detail: "",
        priceAfterScaled: 12_000_000n,
      },
      {
        id: "e1",
        ledger: 100,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5.00 XLM)",
        detail: "",
        priceAfterScaled: 10_500_000n,
      },
      {
        id: "e1-dup",
        ledger: 100,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5.00 XLM)",
        detail: "",
        priceAfterScaled: 10_500_000n,
      },
      {
        id: "e2",
        ledger: 200,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5.00 XLM)",
        detail: "",
        priceAfterScaled: 11_000_000n,
      },
      {
        id: "inv",
        ledger: 150,
        source: "investor",
        kind: "invest",
        headline: "invest",
        detail: "",
      },
    ];

    const pts = buildPriceHistory(events, 12_000_000n);
    assert.deepEqual(
      pts.map((p) => p.priceScaled),
      [10_000_000n, 10_500_000n, 11_000_000n, 12_000_000n]
    );
    assert.equal(pts[pts.length - 1].label, "Actual");
  });

  it("appends live current price when it exceeds the latest indexed event", () => {
    const pts = buildPriceHistory(INITIAL_TESTNET_EVENTS, 11_500_000n);
    assert.deepEqual(
      pts.map((p) => p.priceScaled),
      [10_000_000n, 10_500_000n, 11_500_000n]
    );
    assert.equal(pts[2].label, "Actual");
  });
});

describe("validateTradeInput pre-flight guardrails", () => {
  it("blocks deposits when vault is paused but still allows withdrawals", () => {
    const pausedInvest = validateTradeInput({
      mode: "invest",
      rawInput: "50",
      walletConnected: true,
      walletBalanceXlm: 500,
      userSharesStroops: xlmToStroops(100),
      vaultPaused: true,
      estimatedOutputStroops: xlmToStroops(47),
    });
    assert.equal(pausedInvest.valid, false);
    assert.match(pausedInvest.reason ?? "", /pausada/i);

    const pausedWithdraw = validateTradeInput({
      mode: "withdraw",
      rawInput: "50",
      walletConnected: true,
      walletBalanceXlm: 500,
      userSharesStroops: xlmToStroops(100),
      vaultPaused: true,
      estimatedOutputStroops: xlmToStroops(52.5),
    });
    assert.equal(pausedWithdraw.valid, true);
    assert.equal(pausedWithdraw.reason, null);
  });

  it("rejects empty, zero, and negative inputs", () => {
    for (const bad of ["", "   ", "0", "-10", "abc"]) {
      const res = validateTradeInput({
        mode: "invest",
        rawInput: bad,
        walletConnected: true,
        walletBalanceXlm: 100,
        userSharesStroops: 0n,
        vaultPaused: false,
        estimatedOutputStroops: 0n,
      });
      assert.equal(res.valid, false);
      assert.match(res.reason ?? "", /mayor a 0/i);
    }
  });

  it("enforces XLM balance + 1 XLM fee reserve and Friendbot guidance when connected", () => {
    const unfunded = validateTradeInput({
      mode: "invest",
      rawInput: "10",
      walletConnected: true,
      walletBalanceXlm: 0,
      userSharesStroops: 0n,
      vaultPaused: false,
      estimatedOutputStroops: xlmToStroops(9.5),
    });
    assert.equal(unfunded.valid, false);
    assert.match(unfunded.reason ?? "", /Fondear XLM/i);

    const overBalance = validateTradeInput({
      mode: "invest",
      rawInput: "99.5",
      walletConnected: true,
      walletBalanceXlm: 100,
      userSharesStroops: 0n,
      vaultPaused: false,
      estimatedOutputStroops: xlmToStroops(94),
    });
    assert.equal(overBalance.valid, false);
    assert.match(overBalance.reason ?? "", /99\.00 XLM/);

    const okInvest = validateTradeInput({
      mode: "invest",
      rawInput: "99",
      walletConnected: true,
      walletBalanceXlm: 100,
      userSharesStroops: 0n,
      vaultPaused: false,
      estimatedOutputStroops: xlmToStroops(94),
    });
    assert.equal(okInvest.valid, true);
  });

  it("rejects dust deposits that estimate 0 shares and withdrawals exceeding user shares", () => {
    const dust = validateTradeInput({
      mode: "invest",
      rawInput: "0.0000001",
      walletConnected: true,
      walletBalanceXlm: 100,
      userSharesStroops: 0n,
      vaultPaused: false,
      estimatedOutputStroops: 0n,
    });
    assert.equal(dust.valid, false);
    assert.match(dust.reason ?? "", /demasiado pequeño/i);

    const overWithdraw = validateTradeInput({
      mode: "withdraw",
      rawInput: "101",
      walletConnected: true,
      walletBalanceXlm: 100,
      userSharesStroops: xlmToStroops(100),
      vaultPaused: false,
      estimatedOutputStroops: xlmToStroops(106),
    });
    assert.equal(overWithdraw.valid, false);
    assert.match(overWithdraw.reason ?? "", /Excede tus shares/i);
  });
});

describe("computeSolvencyStatus against Native XLM SAC balance", () => {
  it("reports 100% verified solvency when SAC balance matches total_assets", () => {
    const status = computeSolvencyStatus(xlmToStroops(105), xlmToStroops(105));
    assert.equal(status.verified, true);
    assert.equal(status.solvent, true);
    assert.equal(status.ratioPct, 100);
  });

  it("reports >100% solvency when extra XLM exists and flags shortfall when SAC < total_assets", () => {
    const over = computeSolvencyStatus(xlmToStroops(110), xlmToStroops(100));
    assert.equal(over.solvent, true);
    assert.equal(over.ratioPct, 110);

    const short = computeSolvencyStatus(xlmToStroops(95), xlmToStroops(100));
    assert.equal(short.verified, true);
    assert.equal(short.solvent, false);
    assert.equal(short.ratioPct, 95);
  });

  it("handles empty vault and unverified RPC fallback gracefully", () => {
    const empty = computeSolvencyStatus(0n, 0n);
    assert.equal(empty.verified, true);
    assert.equal(empty.solvent, true);
    assert.equal(empty.ratioPct, 100);

    const unverified = computeSolvencyStatus(null, xlmToStroops(105));
    assert.equal(unverified.verified, false);
    assert.equal(unverified.sacBalanceStroops, null);
  });
});

describe("computeVaultComposition, computePostTradePreview & filterVaultEvents", () => {
  it("splits TVL into principal vs accrued yield and computes exact user pool share", () => {
    const comp = computeVaultComposition(
      xlmToStroops(105),
      xlmToStroops(5),
      xlmToStroops(100),
      xlmToStroops(100)
    );
    assert.equal(comp.principalStroops, xlmToStroops(100));
    assert.equal(comp.yieldStroops, xlmToStroops(5));
    assert.equal(comp.yieldPct, 4.76);
    assert.equal(comp.principalPct, 95.24);
    assert.equal(comp.userPoolSharePct, 100);

    const partial = computeVaultComposition(
      xlmToStroops(200),
      xlmToStroops(20),
      xlmToStroops(50),
      xlmToStroops(200)
    );
    assert.equal(partial.yieldPct, 10);
    assert.equal(partial.principalPct, 90);
    assert.equal(partial.userPoolSharePct, 25);

    const empty = computeVaultComposition(0n, 0n, 0n, 0n);
    assert.equal(empty.principalPct, 0);
    assert.equal(empty.yieldPct, 0);
    assert.equal(empty.userPoolSharePct, 0);
  });

  it("computes accurate before -> after position previews for invest and withdraw", () => {
    const investPreview = computePostTradePreview({
      mode: "invest",
      currentPositionStroops: xlmToStroops(105),
      userSharesStroops: xlmToStroops(100),
      inputStroops: xlmToStroops(100),
      estimatedOutputStroops: 952_380_952n,
    });
    assert.equal(investPreview.nextPositionStroops, xlmToStroops(205));
    assert.equal(investPreview.deltaStroops, xlmToStroops(100));
    assert.equal(investPreview.nextSharesStroops, 1_952_380_952n);

    const withdrawPreview = computePostTradePreview({
      mode: "withdraw",
      currentPositionStroops: xlmToStroops(105),
      userSharesStroops: xlmToStroops(100),
      inputStroops: xlmToStroops(50),
      estimatedOutputStroops: xlmToStroops(52.5),
    });
    assert.equal(withdrawPreview.nextPositionStroops, xlmToStroops(52.5));
    assert.equal(withdrawPreview.deltaStroops, -xlmToStroops(52.5));
    assert.equal(withdrawPreview.nextSharesStroops, xlmToStroops(50));
  });

  it("filters on-chain events by all, yield, and trades", () => {
    const mixed: VaultActivityEvent[] = [
      ...INITIAL_TESTNET_EVENTS,
      {
        id: "w-1",
        ledger: 1_482_050,
        source: "investor",
        kind: "withdraw",
        headline: "Retiro",
        detail: "50 shares",
      },
      {
        id: "p-1",
        ledger: 1_482_060,
        source: "vault",
        kind: "pause",
        headline: "Bóveda pausada",
        detail: "Solo retiros",
      },
    ];

    assert.equal(filterVaultEvents(mixed, "all").length, 4);
    assert.deepEqual(
      filterVaultEvents(mixed, "yield").map((e) => e.kind),
      ["accrue"]
    );
    assert.deepEqual(
      filterVaultEvents(mixed, "trades").map((e) => e.kind),
      ["invest", "withdraw"]
    );
  });
});

describe("projectApyReturns, mergeVaultEvents & parseAccountFromSearch", () => {
  it("projects 30d / 90d / 1y returns using exact BigInt math", () => {
    const horizons = projectApyReturns(xlmToStroops(100), 6000); // 60% APY
    assert.equal(horizons.length, 3);
    // 1 year at 60% APY on 100 XLM = +60.00 XLM -> 160.00 XLM
    assert.equal(horizons[2].days, 365);
    assert.equal(horizons[2].profitStroops, xlmToStroops(60));
    assert.equal(horizons[2].projectedValueStroops, xlmToStroops(160));
    // 30d < 90d < 365d strictly monotonic
    assert.ok(horizons[0].profitStroops > 0n);
    assert.ok(horizons[1].profitStroops > horizons[0].profitStroops);
    assert.ok(horizons[2].profitStroops > horizons[1].profitStroops);

    const zeroApy = projectApyReturns(xlmToStroops(100), 0);
    assert.equal(zeroApy[2].profitStroops, 0n);
    assert.equal(zeroApy[2].projectedValueStroops, xlmToStroops(100));
  });

  it("merges live RPC events with verified baseline milestones without losing history or duplicating txHashes", () => {
    const liveNew: VaultActivityEvent[] = [
      {
        id: "rpc-live-new",
        ledger: 1_500_000,
        source: "investor",
        kind: "invest",
        headline: "Nuevo inversor 50.00 XLM",
        detail: "+47.61 shares",
        txHash: "aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff6666aaaa1111bbbb2222",
      },
      {
        // Duplicate of verified accrue-5 by txHash + kind (live should win)
        id: "rpc-live-accrue-dup",
        ledger: 1_482_041,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5.00 XLM) LIVE",
        detail: "Live RPC copy",
        txHash: INITIAL_TESTNET_EVENTS[0].txHash,
        priceAfterScaled: 10_500_000n,
      },
    ];

    const merged = mergeVaultEvents(liveNew, INITIAL_TESTNET_EVENTS, 10);
    assert.equal(merged.length, 3);
    assert.equal(merged[0].id, "rpc-live-new");
    assert.equal(merged[1].id, "rpc-live-accrue-dup");
    assert.equal(merged[2].id, "verified-invest-100");
  });

  it("validates ?account=G... query parameter safely", () => {
    assert.equal(
      parseAccountFromSearch(`?account=${DEMO_ADMIN_ADDRESS}`),
      DEMO_ADMIN_ADDRESS
    );
    assert.equal(parseAccountFromSearch("?account=INVALID123"), null);
    assert.equal(parseAccountFromSearch(""), null);
  });
});

describe("exhaustive bovedaMeta edge cases & audit export", () => {
  it("buildAuditSnapshot produces valid BigInt-free JSON with contracts, solvency, account, and events", () => {
    const fixedDate = new Date("2026-12-16T12:00:00.000Z");
    const json = buildAuditSnapshot({
      account: DEMO_ADMIN_ADDRESS,
      vaultState: INITIAL_TESTNET_VAULT_STATE,
      position: INITIAL_TESTNET_POSITION,
      solvency: computeSolvencyStatus(xlmToStroops(105), xlmToStroops(105)),
      composition: computeVaultComposition(
        xlmToStroops(105),
        xlmToStroops(5),
        xlmToStroops(100),
        xlmToStroops(100)
      ),
      events: INITIAL_TESTNET_EVENTS,
      generatedAt: fixedDate,
    });
    const parsed = JSON.parse(json) as {
      network: string;
      generatedAt: string;
      vault: { sacSolvency: { ratioPct: number; solvent: boolean } };
      account: { address: string; poolSharePct: number };
      recentEvents: Array<{ id: string }>;
    };
    assert.equal(parsed.network, "Stellar Soroban Testnet");
    assert.equal(parsed.generatedAt, "2026-12-16T12:00:00.000Z");
    assert.equal(parsed.vault.sacSolvency.ratioPct, 100);
    assert.equal(parsed.vault.sacSolvency.solvent, true);
    assert.equal(parsed.account.address, DEMO_ADMIN_ADDRESS);
    assert.equal(parsed.account.poolSharePct, 100);
    assert.equal(parsed.recentEvents.length, 2);
  });

  it("buildAuditSnapshot handles null vaultState, null position, and unverified SAC cleanly", () => {
    const json = buildAuditSnapshot({
      account: DEMO_ADMIN_ADDRESS,
      vaultState: null,
      position: null,
      solvency: computeSolvencyStatus(null, 0n),
      composition: computeVaultComposition(0n, 0n, 0n, 0n),
      events: [],
    });
    const parsed = JSON.parse(json) as {
      vault: null;
      account: { shares: string; currentValueXlm: string };
      recentEvents: unknown[];
    };
    assert.equal(parsed.vault, null);
    assert.equal(parsed.account.shares, "0.0000000");
    assert.equal(parsed.account.currentValueXlm, "0.0000000");
    assert.equal(parsed.recentEvents.length, 0);
  });

  it("previewDepositShares handles 1-stroop dust, huge whale BigInts, and empty totals", () => {
    // 1 stroop into 1.50 priced vault floors to 0 shares
    assert.equal(previewDepositShares(1n, 150n, 100n), 0n);
    // Huge 100M XLM deposit at 1.00
    const whale = 100_000_000n * BigInt(STROOPS_PER_XLM);
    assert.equal(previewDepositShares(whale, whale, whale), whale);
    // Empty vault mints 1:1
    assert.equal(previewDepositShares(500n, 0n, 0n), 500n);
    assert.equal(previewDepositShares(0n, 100n, 100n), 0n);
    assert.equal(previewDepositShares(-5n, 100n, 100n), 0n);
  });

  it("previewWithdrawAssets rounds down safely for odd stroops and handles empty vault", () => {
    assert.equal(previewWithdrawAssets(1n, 10n, 3n), 3n);
    assert.equal(previewWithdrawAssets(0n, 100n, 100n), 0n);
    assert.equal(previewWithdrawAssets(-1n, 100n, 100n), 0n);
    assert.equal(previewWithdrawAssets(50n, 0n, 0n), 0n);
    assert.equal(previewWithdrawAssets(50n, 100n, 0n), 0n);
  });

  it("simulateAccrueImpact handles chained multi-step yields and partial pool ownership", () => {
    // User holds 25% of pool (25 of 100 shares) -> +20 XLM yield adds +5 XLM to user
    const sim = simulateAccrueImpact(
      xlmToStroops(25),
      xlmToStroops(100),
      xlmToStroops(100),
      xlmToStroops(20)
    );
    assert.equal(sim.nextPriceScaled, 12_000_000n);
    assert.equal(sim.nextUserValue, xlmToStroops(30));
    assert.equal(sim.userDelta, xlmToStroops(5));
  });

  it("simulateAccrueImpact preserves current price when yield is 0 or negative", () => {
    const zero = simulateAccrueImpact(
      xlmToStroops(100),
      xlmToStroops(105),
      xlmToStroops(100),
      0n
    );
    assert.equal(zero.nextPriceScaled, 10_500_000n);
    assert.equal(zero.userDelta, 0n);

    const neg = simulateAccrueImpact(
      xlmToStroops(100),
      xlmToStroops(105),
      xlmToStroops(100),
      -10n
    );
    assert.equal(neg.nextPriceScaled, 10_500_000n);
    assert.equal(neg.userDelta, 0n);
  });

  it("xlmToStroops rejects NaN, Infinity, -Infinity, 0, and negative inputs", () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -0.01, -999]) {
      assert.throws(() => xlmToStroops(bad), /mayor que 0/i);
    }
    assert.equal(xlmToStroops(0.0000001), 1n);
  });

  it("formatXlm, formatSharePrice, and formatApyPercent format boundaries cleanly", () => {
    assert.equal(formatXlm(0n), "0.00");
    assert.equal(formatXlm(xlmToStroops(1234.5678), 4), "1,234.5678");
    assert.equal(formatSharePrice(PRICE_SCALE), "1.0000");
    assert.equal(formatSharePrice(12_345_678n), "1.2346");
    assert.equal(formatApyPercent(0), "0.00%");
    assert.equal(formatApyPercent(50_000), "500.00%");
  });

  it("shortenAddress preserves short values and truncates 56-char Stellar keys with custom bounds", () => {
    assert.equal(shortenAddress("SHORT", 4, 4), "SHORT");
    assert.equal(shortenAddress("", 4, 4), "");
    assert.equal(shortenAddress(DEMO_ADMIN_ADDRESS, 4, 4), "GCJL…5UKS");
    assert.equal(shortenAddress(DEMO_ADMIN_ADDRESS, 6, 6), "GCJLYY…UQ5UKS");
  });

  it("isValidStellarAddress rejects C-contract IDs, S-secret keys, lowercase, and wrong lengths", () => {
    assert.equal(isValidStellarAddress(DEMO_ADMIN_ADDRESS), true);
    assert.equal(isValidStellarAddress(`  ${DEMO_ADMIN_ADDRESS}  `), true);
    assert.equal(
      isValidStellarAddress("CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ"),
      false
    );
    assert.equal(
      isValidStellarAddress("SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"),
      false
    );
    assert.equal(isValidStellarAddress(DEMO_ADMIN_ADDRESS.toLowerCase()), false);
    assert.equal(isValidStellarAddress(DEMO_ADMIN_ADDRESS.slice(0, 55)), false);
  });

  it("buildPriceHistory ignores non-accrue events and invalid priceAfterScaled entries", () => {
    const noise: VaultActivityEvent[] = [
      {
        id: "inv",
        ledger: 10,
        source: "investor",
        kind: "invest",
        headline: "Invest",
        detail: "",
      },
      {
        id: "bad-accrue",
        ledger: 11,
        source: "vault",
        kind: "accrue",
        headline: "Zero price",
        detail: "",
        priceAfterScaled: 0n,
      },
    ];
    const pts = buildPriceHistory(noise, 10_200_000n);
    assert.equal(pts.length, 2);
    assert.equal(pts[0].priceScaled, 10_000_000n);
    assert.equal(pts[1].priceScaled, 10_200_000n);
  });

  it("buildPriceHistory sorts out-of-order accrue events and appends higher live price", () => {
    const unordered: VaultActivityEvent[] = [
      {
        id: "a2",
        ledger: 200,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5)",
        detail: "",
        priceAfterScaled: 11_000_000n,
      },
      {
        id: "a1",
        ledger: 100,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5)",
        detail: "",
        priceAfterScaled: 10_500_000n,
      },
    ];
    const pts = buildPriceHistory(unordered, 11_500_000n);
    assert.deepEqual(
      pts.map((p) => p.priceScaled),
      [10_000_000n, 10_500_000n, 11_000_000n, 11_500_000n]
    );
  });

  it("computeVaultComposition clamps yield > totalAssets and userShares > totalShares", () => {
    const clamped = computeVaultComposition(
      xlmToStroops(100),
      xlmToStroops(150),
      xlmToStroops(120),
      xlmToStroops(100)
    );
    assert.equal(clamped.principalStroops, 0n);
    assert.equal(clamped.yieldStroops, xlmToStroops(100));
    assert.equal(clamped.yieldPct, 100);
    assert.equal(clamped.principalPct, 0);
    assert.equal(clamped.userPoolSharePct, 100);
  });

  it("computeVaultComposition handles negative inputs safely without NaN", () => {
    const neg = computeVaultComposition(-10n, -5n, -1n, -10n);
    assert.equal(neg.principalPct, 0);
    assert.equal(neg.yieldPct, 0);
    assert.equal(neg.userPoolSharePct, 0);
  });

  it("computePostTradePreview clamps withdraw to 0 when estimated output exceeds position", () => {
    const res = computePostTradePreview({
      mode: "withdraw",
      currentPositionStroops: xlmToStroops(50),
      userSharesStroops: xlmToStroops(40),
      inputStroops: xlmToStroops(60),
      estimatedOutputStroops: xlmToStroops(75),
    });
    assert.equal(res.nextPositionStroops, 0n);
    assert.equal(res.nextSharesStroops, 0n);
    assert.equal(res.deltaStroops, -xlmToStroops(50));
  });

  it("computePostTradePreview returns unchanged position when input or output is 0", () => {
    const res = computePostTradePreview({
      mode: "invest",
      currentPositionStroops: xlmToStroops(105),
      userSharesStroops: xlmToStroops(100),
      inputStroops: 0n,
      estimatedOutputStroops: 0n,
    });
    assert.equal(res.nextPositionStroops, xlmToStroops(105));
    assert.equal(res.deltaStroops, 0n);
  });

  it("projectApyReturns supports custom horizons, huge principals, and negative guardrails", () => {
    const custom = projectApyReturns(xlmToStroops(1_000_000), 50_000, [
      { days: 7, label: "7d" },
      { days: 365, label: "1y" },
    ]);
    assert.equal(custom.length, 2);
    assert.equal(custom[1].profitStroops, xlmToStroops(5_000_000));

    const neg = projectApyReturns(-100n, -500);
    assert.equal(neg[0].profitStroops, 0n);
    assert.equal(neg[0].projectedValueStroops, 0n);
  });

  it("mergeVaultEvents enforces limit, orders descending by ledger, and handles events without txHash", () => {
    const live: VaultActivityEvent[] = [
      { id: "no-hash-a", ledger: 50, source: "vault", kind: "pause", headline: "A", detail: "" },
      { id: "no-hash-b", ledger: 90, source: "vault", kind: "pause", headline: "B", detail: "" },
    ];
    const base: VaultActivityEvent[] = [
      { id: "no-hash-a", ledger: 50, source: "vault", kind: "pause", headline: "A dup", detail: "" },
      { id: "base-old", ledger: 10, source: "vault", kind: "invest", headline: "Old", detail: "" },
    ];
    const merged = mergeVaultEvents(live, base, 2);
    assert.deepEqual(
      merged.map((e) => e.id),
      ["no-hash-b", "no-hash-a"]
    );
  });

  it("parseAccountFromSearch handles multiple query params and ignores extra whitespace", () => {
    assert.equal(
      parseAccountFromSearch(`?tab=sim&account=%20${DEMO_ADMIN_ADDRESS}%20&foo=bar`),
      DEMO_ADMIN_ADDRESS
    );
    assert.equal(parseAccountFromSearch("?foo=bar"), null);
  });

  it("validateTradeInput allows preview mode when disconnected and blocks withdraw dust when connected", () => {
    const previewOk = validateTradeInput({
      mode: "invest",
      rawInput: "50000",
      walletConnected: false,
      walletBalanceXlm: null,
      userSharesStroops: 0n,
      vaultPaused: false,
      estimatedOutputStroops: xlmToStroops(47619),
    });
    assert.equal(previewOk.valid, true);

    const withdrawDust = validateTradeInput({
      mode: "withdraw",
      rawInput: "0.0000001",
      walletConnected: true,
      walletBalanceXlm: 100,
      userSharesStroops: xlmToStroops(10),
      vaultPaused: false,
      estimatedOutputStroops: 0n,
    });
    assert.equal(withdrawDust.valid, false);
    assert.match(withdrawDust.reason ?? "", /demasiado pequeña/i);
  });
});

describe("Soroban RPC telemetry, multi-investor fairness & judge guide", () => {
  it("extractSimulationTelemetry parses ledger, fee, CPU, footprint keys, auth, and diagnostic events", () => {
    const mockSim = {
      latestLedger: 1_512_345,
      minResourceFee: "58420",
      events: [{}, {}, {}],
      result: { auth: [{}, {}] },
      transactionData: {
        getFootprint: () => ({
          readOnly: () => ["k1", "k2", "k3"],
          readWrite: () => ["w1", "w2"],
        }),
        build: () => ({
          resources: () => ({
            instructions: () => 804_277,
          }),
        }),
      },
    };
    const tel = extractSimulationTelemetry("investor.invest(user, amount)", mockSim, 243.7);
    assert.equal(tel.method, "investor.invest(user, amount)");
    assert.equal(tel.latestLedger, 1_512_345);
    assert.equal(tel.minResourceFeeStroops, 58_420n);
    assert.equal(tel.cpuInstructions, 804_277);
    assert.equal(tel.readOnlyKeys, 3);
    assert.equal(tel.readWriteKeys, 2);
    assert.equal(tel.authEntryCount, 2);
    assert.equal(tel.diagnosticEventCount, 3);
    assert.equal(tel.latencyMs, 244);
  });

  it("extractSimulationTelemetry degrades safely on null, throwing getters, or invalid fee strings", () => {
    const brokenSim = {
      latestLedger: Number.NaN,
      minResourceFee: "not-a-bigint",
      transactionData: {
        getFootprint: () => {
          throw new Error("corrupt footprint");
        },
        build: () => {
          throw new Error("corrupt resources");
        },
      },
    };
    const tel = extractSimulationTelemetry("vault.get_vault_state()", brokenSim, -5);
    assert.equal(tel.latestLedger, null);
    assert.equal(tel.minResourceFeeStroops, null);
    assert.equal(tel.cpuInstructions, null);
    assert.equal(tel.readOnlyKeys, 0);
    assert.equal(tel.readWriteKeys, 0);
    assert.equal(tel.authEntryCount, 0);
    assert.equal(tel.latencyMs, 0);

    const nullTel = extractSimulationTelemetry("noop", null, 12);
    assert.equal(nullTel.latestLedger, null);
    assert.equal(nullTel.latencyMs, 12);
  });

  it("extractSimulationTelemetry accepts bigint CPU instructions", () => {
    const tel = extractSimulationTelemetry(
      "vault.accrue",
      {
        latestLedger: 99,
        minResourceFee: 12000n,
        transactionData: {
          build: () => ({ resources: () => ({ instructions: () => 435_270n }) }),
        },
      },
      55
    );
    assert.equal(tel.minResourceFeeStroops, 12_000n);
    assert.equal(tel.cpuInstructions, 435_270);
  });

  it("formatResourceFeeXlm formats micro-fees in stroops and larger fees in XLM", () => {
    assert.equal(formatResourceFeeXlm(null), "—");
    assert.equal(formatResourceFeeXlm(-1n), "—");
    assert.equal(formatResourceFeeXlm(500n), "500 stroops");
    assert.equal(formatResourceFeeXlm(58_420n), "0.00584 XLM");
    assert.equal(formatResourceFeeXlm(1_000_000n), "0.10000 XLM");
  });

  it("formatCpuInstructions scales cleanly across raw, k, and M buckets", () => {
    assert.equal(formatCpuInstructions(null), "—");
    assert.equal(formatCpuInstructions(0), "—");
    assert.equal(formatCpuInstructions(750), "750 CPU");
    assert.equal(formatCpuInstructions(804_277), "804k CPU");
    assert.equal(formatCpuInstructions(1_450_000), "1.45M CPU");
  });

  it("computeMultiInvestorFairness proves zero dilution for exact prompt example (+5 XLM)", () => {
    const f = computeMultiInvestorFairness(5, 100);
    assert.equal(f.priceBeforeScaled, 10_000_000n);
    assert.equal(f.priceAfterScaled, 10_500_000n);
    assert.equal(f.aliceSharesStroops, 1_000_000_000n);
    assert.equal(f.bobSharesStroops, 952_380_952n);
    assert.equal(f.aliceValueBeforeBob, 1_050_000_000n);
    assert.ok(f.aliceValueAfterBob >= 1_049_999_999n);
    assert.ok(f.dilutionStroops <= 1n);
    assert.equal(f.bobProfitStroops, 0n);
  });

  it("computeMultiInvestorFairness scales correctly for high yield (+50 XLM)", () => {
    const f = computeMultiInvestorFairness(50, 100);
    assert.equal(f.priceAfterScaled, 15_000_000n);
    // Bob receives floor(100 / 1.50) = 66.6666666 shares
    assert.equal(f.bobSharesStroops, 666_666_666n);
    assert.ok(f.aliceProfitStroops >= xlmToStroops(50) - 1n);
    assert.ok(f.bobValueAfterBob <= xlmToStroops(100));
  });

  it("computeMultiInvestorFairness handles 0 yield and invalid inputs gracefully", () => {
    const zero = computeMultiInvestorFairness(0, 100);
    assert.equal(zero.aliceSharesStroops, zero.bobSharesStroops);
    assert.equal(zero.aliceProfitStroops, 0n);
    assert.equal(zero.dilutionStroops, 0n);

    const fallback = computeMultiInvestorFairness(-10, 0);
    assert.equal(fallback.depositEachStroops, xlmToStroops(100));
    assert.equal(fallback.yieldStroops, xlmToStroops(5));
  });

  it("formatRawRpcInspection serializes BigInts cleanly for live RPC inspection", () => {
    const raw = formatRawRpcInspection({
      vaultState: INITIAL_TESTNET_VAULT_STATE,
      position: INITIAL_TESTNET_POSITION,
      telemetry: {
        method: "investor.get_position(user)",
        latestLedger: 1_512_000,
        minResourceFeeStroops: 31_500n,
        cpuInstructions: 389_716,
        readOnlyKeys: 4,
        readWriteKeys: 0,
        authEntryCount: 0,
        diagnosticEventCount: 2,
        latencyMs: 180,
      },
    });
    const parsed = JSON.parse(raw) as {
      rpcEndpoint: string;
      telemetry: { minResourceFeeStroops: string; footprint: { readOnlyKeys: number } };
      "vault.get_vault_state()": { total_assets: string };
      "investor.get_position(account)": { current_value: string };
    };
    assert.match(parsed.rpcEndpoint, /soroban-testnet\.stellar\.org/);
    assert.equal(parsed.telemetry.minResourceFeeStroops, "31500");
    assert.equal(parsed.telemetry.footprint.readOnlyKeys, 4);
    assert.equal(parsed["vault.get_vault_state()"].total_assets, "1050000000");
    assert.equal(parsed["investor.get_position(account)"].current_value, "1050000000");
  });

  it("formatRawRpcInspection handles null states cleanly", () => {
    const parsed = JSON.parse(
      formatRawRpcInspection({ vaultState: null, position: null, telemetry: null })
    ) as { telemetry: null; "vault.get_vault_state()": null };
    assert.equal(parsed.telemetry, null);
    assert.equal(parsed["vault.get_vault_state()"], null);
  });

  it("computeJudgeChecklistStatus tracks partial and complete evaluation progress", () => {
    const empty = computeJudgeChecklistStatus({
      walletReady: false,
      tradedOnChain: false,
      verifiedMechanism: false,
    });
    assert.equal(empty.completedCount, 0);
    assert.equal(empty.totalCount, 3);

    const partial = computeJudgeChecklistStatus({
      walletReady: true,
      tradedOnChain: false,
      verifiedMechanism: true,
    });
    assert.equal(partial.completedCount, 2);

    const done = computeJudgeChecklistStatus({
      walletReady: true,
      tradedOnChain: true,
      verifiedMechanism: true,
    });
    assert.equal(done.completedCount, 3);
  });

  it("computeJudgeChecklistStatus preserves individual step flags accurately", () => {
    const res = computeJudgeChecklistStatus({
      walletReady: false,
      tradedOnChain: true,
      verifiedMechanism: false,
    });
    assert.equal(res.walletReady, false);
    assert.equal(res.tradedOnChain, true);
    assert.equal(res.verifiedMechanism, false);
    assert.equal(res.completedCount, 1);
  });
});
