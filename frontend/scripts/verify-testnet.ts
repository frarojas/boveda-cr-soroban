/**
 * One-command live Stellar Soroban Testnet audit script for Bóveda Pura Vida.
 *
 * Verifies against live deployed Testnet contracts (gas-free):
 *  1. Vault & Investor contracts are live and readable via Soroban RPC
 *  2. 1:1 On-chain solvency invariant: SAC.balance(VAULT_CONTRACT_ID) >= vault.total_assets
 *  3. Cross-contract position math: investor.get_position(admin) matches shares * price_per_share
 *  4. Live RPC try_* error enforcement: invest(0) -> InvalidAmount (#1) & non-admin accrue -> Auth
 *
 * Usage:
 *   cd frontend && pnpm verify:testnet
 */
import * as StellarSdk from "@stellar/stellar-sdk";
import {
  DEMO_ADMIN_ADDRESS,
  INVESTOR_CONTRACT_ID,
  NATIVE_XLM_SAC_ID,
  PRICE_SCALE,
  VAULT_CONTRACT_ID,
  computeSolvencyStatus,
  fetchPositionWithTelemetry,
  fetchVaultOverview,
  formatApyPercent,
  formatCpuInstructions,
  formatResourceFeeXlm,
  formatSharePrice,
  formatXlm,
  simulateCrossContractError,
} from "../src/lib/bovedaContract.ts";

function ok(label: string, detail: string) {
  console.log(`  \x1b[32m✔\x1b[0m ${label} — ${detail}`);
}

function fail(label: string, detail: string): never {
  console.error(`  \x1b[31m✘\x1b[0m ${label} — ${detail}`);
  process.exit(1);
}

async function main() {
  console.log("\n=== Bóveda Pura Vida · Auditoría en vivo (Stellar Soroban Testnet) ===");
  console.log(`  Vault:    ${VAULT_CONTRACT_ID}`);
  console.log(`  Investor: ${INVESTOR_CONTRACT_ID}`);
  console.log(`  XLM SAC:  ${NATIVE_XLM_SAC_ID}\n`);

  // 1. Live Vault overview + SAC balance
  const overview = await fetchVaultOverview();
  const { vault, investorCount, vaultSacBalance, telemetry: vaultTel } = overview;

  if (vault.total_assets <= 0n || vault.total_shares <= 0n) {
    fail("Estado de Bóveda", "total_assets o total_shares es 0 en Testnet.");
  }
  ok(
    "BovedaVaultContract activo",
    `TVL ${formatXlm(vault.total_assets)} XLM · Precio ${formatSharePrice(vault.price_per_share)} XLM/share · APY ${formatApyPercent(vault.estimated_apy_bps)} · Ledger #${vaultTel.latestLedger ?? "?"}`
  );

  // 2. 1:1 On-chain solvency check against Native XLM SAC
  const solvency = computeSolvencyStatus(vaultSacBalance, vault.total_assets);
  if (!solvency.verified || !solvency.solvent || solvency.sacBalanceStroops === null) {
    fail(
      "Solvencia SAC 1:1",
      `Balance SAC (${String(vaultSacBalance)}) < total_assets (${vault.total_assets})`
    );
  }
  ok(
    "Invariante de solvencia 1:1 (SAC)",
    `SAC.balance(vault) = ${formatXlm(solvency.sacBalanceStroops)} XLM >= total_assets (${solvency.ratioPct.toFixed(1)}%)`
  );

  // 3. Cross-contract investor.get_position(admin)
  const { report: pos, telemetry: posTel } = await fetchPositionWithTelemetry(
    DEMO_ADMIN_ADDRESS
  );
  const expectedVal = (pos.shares * pos.price_per_share) / BigInt(PRICE_SCALE);
  const diff =
    pos.current_value > expectedVal
      ? pos.current_value - expectedVal
      : expectedVal - pos.current_value;

  if (diff > 10n) {
    fail(
      "Consistencia cross-contract get_position()",
      `current_value=${pos.current_value} difiere de shares*price=${expectedVal}`
    );
  }
  ok(
    "BovedaInvestorContract::get_position()",
    `${formatXlm(pos.shares)} shares -> ${formatXlm(pos.current_value)} XLM (+${formatXlm(pos.profit)} XLM) · ${investorCount} inversores · Fee ${formatResourceFeeXlm(posTel.minResourceFeeStroops)} · ${formatCpuInstructions(posTel.cpuInstructions)}`
  );

  // 4. Live RPC try_* error checks (gas-free simulations)
  const randomStranger = StellarSdk.Keypair.random().publicKey();
  const [zeroSim, overSim, authSim] = await Promise.all([
    simulateCrossContractError("invalid_amount", DEMO_ADMIN_ADDRESS),
    simulateCrossContractError("insufficient_shares", DEMO_ADMIN_ADDRESS),
    simulateCrossContractError("non_admin_accrue", randomStranger),
  ]);

  if (!zeroSim.passedAsExpected) {
    fail("try_* Monto 0", zeroSim.rawError);
  }
  ok(
    "Simulación RPC invest(0)",
    `${zeroSim.expectedCode} capturado en ${zeroSim.latencyMs} ms`
  );

  if (!overSim.passedAsExpected) {
    fail("try_* Retiro excedido", overSim.rawError);
  }
  ok(
    "Simulación RPC withdraw(excedido)",
    `${overSim.expectedCode} capturado en ${overSim.latencyMs} ms`
  );

  if (!authSim.passedAsExpected) {
    fail("Seguridad admin.require_auth()", authSim.rawError);
  }
  ok(
    "Protección admin.require_auth() en accrue()",
    `${authSim.expectedCode} verificado en ${authSim.latencyMs} ms`
  );

  console.log("\n\x1b[32mTodas las verificaciones on-chain en Stellar Testnet pasaron (6/6).\x1b[0m\n");
}

main().catch((err) => {
  console.error("\n\x1b[31mError ejecutando auditoría Testnet:\x1b[0m", err);
  process.exit(1);
});
