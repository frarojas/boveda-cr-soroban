import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRICE_SCALE,
  STROOPS_PER_XLM,
  formatApyPercent,
  formatSharePrice,
  formatXlm,
  previewDepositShares,
  previewWithdrawAssets,
  shortenAddress,
  simulateAccrueImpact,
  stroopsToXlm,
  xlmToStroops,
} from "../src/lib/bovedaMeta.ts";

describe("bovedaMeta math & formatting", () => {
  it("matches exact prompt example: 100 XLM -> 100 shares @ 1.00 -> accrue(5) -> 1.05 -> 105 XLM", () => {
    const deposit = xlmToStroops(100);
    assert.equal(deposit, 1_000_000_000n);

    // First deposit mints 1:1 shares at price 1.0000
    const shares = previewDepositShares(deposit, 0n, 0n);
    assert.equal(shares, 1_000_000_000n);
    assert.equal(formatSharePrice(BigInt(PRICE_SCALE)), "1.0000");

    // Admin calls accrue(5 XLM)
    const yieldAmount = xlmToStroops(5);
    const sim = simulateAccrueImpact(shares, deposit, shares, yieldAmount);
    assert.equal(sim.nextPriceScaled, 10_500_000n);
    assert.equal(formatSharePrice(sim.nextPriceScaled), "1.0500");
    assert.equal(sim.nextUserValue, 1_050_000_000n);
    assert.equal(sim.userDelta, 50_000_000n);

    // Full withdrawal returns 105 XLM
    const redeemed = previewWithdrawAssets(shares, deposit + yieldAmount, shares);
    assert.equal(redeemed, 1_050_000_000n);
    assert.equal(stroopsToXlm(redeemed), 105);
  });

  it("computes fair shares for a second depositor after accrue", () => {
    // Vault has 105 XLM and 100 shares (price = 1.05)
    const totalAssets = xlmToStroops(105);
    const totalShares = xlmToStroops(100);
    // Second user deposits 105 XLM -> gets 100 shares
    const sharesBob = previewDepositShares(xlmToStroops(105), totalAssets, totalShares);
    assert.equal(sharesBob, xlmToStroops(100));
  });

  it("validates xlmToStroops input bounds and formats APY & addresses", () => {
    assert.throws(() => xlmToStroops(0));
    assert.throws(() => xlmToStroops(-5));
    assert.throws(() => xlmToStroops(Number.NaN));

    assert.equal(STROOPS_PER_XLM, 10_000_000);
    assert.equal(formatApyPercent(6000), "60.00%");
    assert.equal(formatApyPercent(1250), "12.50%");
    assert.equal(formatXlm(1_050_000_000n), "105,00".replace(",", formatXlm(10_000_000n).includes(",") ? "," : "."));
    assert.equal(
      shortenAddress("CA7TZBZOJQSYHAUGBGE6EIXMCWCL7PVBP3CDUOIOQ6FFQ2YEEOAVSTGJ", 6, 5),
      "CA7TZB…VSTGJ"
    );
  });
});
