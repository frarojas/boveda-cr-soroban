import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEMO_ADMIN_ADDRESS,
  INITIAL_TESTNET_EVENTS,
  INITIAL_TESTNET_POSITION,
  INITIAL_TESTNET_VAULT_STATE,
  PRICE_SCALE,
  STROOPS_PER_XLM,
  buildPriceHistory,
  computePostTradePreview,
  computeSolvencyStatus,
  computeVaultComposition,
  filterVaultEvents,
  formatApyPercent,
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
