import * as StellarSdk from "@stellar/stellar-sdk";
import { contract } from "@stellar/stellar-sdk";
import {
  DEMO_ADMIN_ADDRESS,
  INVESTOR_CONTRACT_ID,
  NETWORK_PASSPHRASE,
  TESTNET_HORIZON_URL,
  TESTNET_RPC_URL,
  VAULT_CONTRACT_ID,
  formatApyPercent,
  formatSharePrice,
  formatXlm,
  shortenAddress,
  type RawPositionReport,
  type RawVaultState,
  type VaultActivityEvent,
} from "./bovedaMeta.ts";

export * from "./bovedaMeta.ts";

interface VaultContractMethods {
  get_vault_state: (
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<RawVaultState>>;
  shares_of: (
    args: { account: string },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  price_per_share: (
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  convert_to_assets: (
    args: { shares: bigint },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  accrue: (
    args: { yield_amount: bigint },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  set_paused: (
    args: { paused: boolean },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<null>>;
}

interface InvestorContractMethods {
  invest: (
    args: { user: string; amount: bigint },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  withdraw: (
    args: { user: string; shares: bigint },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<bigint>>;
  get_position: (
    args: { user: string },
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<RawPositionReport>>;
  get_investor_count: (
    options?: contract.MethodOptions
  ) => Promise<contract.AssembledTransaction<number>>;
}

const INVESTOR_ERROR_MESSAGES: Record<number, string> = {
  1: "El monto debe ser mayor a 0 XLM.",
  2: "No tenés suficientes shares en tu posición para retirar esa cantidad.",
  3: "El contrato Bóveda rechazó el depósito (verificá saldo o estado de pausa).",
  4: "El contrato Bóveda rechazó el retiro solicitado.",
  5: "No se pudo leer el estado actual desde el contrato Bóveda.",
  6: "Error aritmético interno al calcular la posición.",
};

const VAULT_ERROR_MESSAGES: Record<number, string> = {
  1: "El monto ingresado debe ser mayor a 0 XLM.",
  2: "Shares insuficientes para completar el retiro.",
  3: "El depósito es demasiado pequeño para emitir shares.",
  4: "El retiro es demasiado pequeño para devolver activos.",
  5: "No hay shares activas en la bóveda para distribuir rendimiento.",
  6: "La bóveda se encuentra pausada temporalmente por el administrador.",
  7: "Error aritmético interno en la bóveda.",
};

export function mapContractError(
  errVal: unknown,
  source: "investor" | "vault" = "investor"
): Error {
  const raw =
    errVal instanceof Error
      ? errVal.message
      : typeof errVal === "string"
        ? errVal
        : String(errVal ?? "");

  if (/rejected|declined|cancel/i.test(raw)) {
    return new Error("Firma cancelada en la wallet.");
  }

  const codeMatch =
    raw.match(/Error\(Contract,\s*#(\d+)\)/i) || raw.match(/^(\d+)$/);
  if (codeMatch) {
    const code = Number(codeMatch[1]);
    const table =
      source === "vault" ? VAULT_ERROR_MESSAGES : INVESTOR_ERROR_MESSAGES;
    if (table[code]) {
      return new Error(table[code]);
    }
  }

  if (/Error\(Auth,\s*InvalidAction\)/i.test(raw)) {
    return new Error(
      source === "vault"
        ? "Solo la cuenta administradora puede ejecutar accrue() o pausar la bóveda."
        : "Falta autorización de firma para esta cuenta en Testnet."
    );
  }

  if (/balance is not sufficient|insufficient balance/i.test(raw)) {
    return new Error("Saldo XLM insuficiente en Testnet. Podés fondear con Friendbot.");
  }

  return new Error(raw || "Error al ejecutar la transacción en Stellar Testnet.");
}

function unwrapContractResult<T>(
  res: unknown,
  source: "investor" | "vault" = "investor"
): T {
  if (res && typeof res === "object") {
    const candidate = res as {
      isErr?: () => boolean;
      unwrap?: () => T;
      unwrapErr?: () => unknown;
      value?: T;
    };
    if (typeof candidate.isErr === "function" && candidate.isErr()) {
      const errVal =
        typeof candidate.unwrapErr === "function"
          ? candidate.unwrapErr()
          : "Error del contrato";
      throw mapContractError(errVal, source);
    }
    if (typeof candidate.unwrap === "function") {
      return candidate.unwrap();
    }
    if ("value" in candidate) {
      return candidate.value as T;
    }
  }
  return res as T;
}

async function getVaultClient(
  publicKey?: string,
  signTransaction?: contract.ClientOptions["signTransaction"]
) {
  return contract.Client.from<VaultContractMethods>({
    contractId: VAULT_CONTRACT_ID,
    rpcUrl: TESTNET_RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    publicKey: publicKey ?? DEMO_ADMIN_ADDRESS,
    signTransaction,
  });
}

async function getInvestorClient(
  publicKey?: string,
  signTransaction?: contract.ClientOptions["signTransaction"]
) {
  return contract.Client.from<InvestorContractMethods>({
    contractId: INVESTOR_CONTRACT_ID,
    rpcUrl: TESTNET_RPC_URL,
    networkPassphrase: NETWORK_PASSPHRASE,
    publicKey: publicKey ?? DEMO_ADMIN_ADDRESS,
    signTransaction,
  });
}

export interface VaultOverviewSnapshot {
  vault: RawVaultState;
  investorCount: number;
}

export async function fetchVaultOverview(): Promise<VaultOverviewSnapshot> {
  const [vaultClient, investorClient] = await Promise.all([
    getVaultClient(),
    getInvestorClient(),
  ]);
  const [stateTx, countTx] = await Promise.all([
    vaultClient.get_vault_state(),
    investorClient.get_investor_count(),
  ]);
  return {
    vault: unwrapContractResult<RawVaultState>(stateTx.result, "vault"),
    investorCount: Number(
      unwrapContractResult<number>(countTx.result, "investor") ?? 0
    ),
  };
}

export async function fetchPositionReport(
  userAddress: string
): Promise<RawPositionReport> {
  const client = await getInvestorClient(userAddress);
  const tx = await client.get_position({ user: userAddress });
  return unwrapContractResult<RawPositionReport>(tx.result, "investor");
}

export async function investTx(
  userAddress: string,
  amountStroops: bigint,
  signTransaction: contract.ClientOptions["signTransaction"]
): Promise<{ sharesReceived: bigint; txHash: string }> {
  try {
    const client = await getInvestorClient(userAddress, signTransaction);
    const tx = await client.invest({
      user: userAddress,
      amount: amountStroops,
    });
    const sent = await tx.signAndSend();
    return {
      sharesReceived: unwrapContractResult<bigint>(sent.result, "investor"),
      txHash: sent.sendTransactionResponse?.hash ?? "",
    };
  } catch (err) {
    throw mapContractError(err, "investor");
  }
}

export async function withdrawTx(
  userAddress: string,
  shares: bigint,
  signTransaction: contract.ClientOptions["signTransaction"]
): Promise<{ assetsReceived: bigint; txHash: string }> {
  try {
    const client = await getInvestorClient(userAddress, signTransaction);
    const tx = await client.withdraw({
      user: userAddress,
      shares,
    });
    const sent = await tx.signAndSend();
    return {
      assetsReceived: unwrapContractResult<bigint>(sent.result, "investor"),
      txHash: sent.sendTransactionResponse?.hash ?? "",
    };
  } catch (err) {
    throw mapContractError(err, "investor");
  }
}

export async function accrueYieldTx(
  adminAddress: string,
  yieldStroops: bigint,
  signTransaction: contract.ClientOptions["signTransaction"]
): Promise<{ newPriceScaled: bigint; txHash: string }> {
  try {
    const client = await getVaultClient(adminAddress, signTransaction);
    const tx = await client.accrue({ yield_amount: yieldStroops });
    const sent = await tx.signAndSend();
    return {
      newPriceScaled: unwrapContractResult<bigint>(sent.result, "vault"),
      txHash: sent.sendTransactionResponse?.hash ?? "",
    };
  } catch (err) {
    throw mapContractError(err, "vault");
  }
}

export async function setVaultPausedTx(
  adminAddress: string,
  paused: boolean,
  signTransaction: contract.ClientOptions["signTransaction"]
): Promise<{ txHash: string }> {
  try {
    const client = await getVaultClient(adminAddress, signTransaction);
    const tx = await client.set_paused({ paused });
    const sent = await tx.signAndSend();
    unwrapContractResult<null>(sent.result, "vault");
    return {
      txHash: sent.sendTransactionResponse?.hash ?? "",
    };
  } catch (err) {
    throw mapContractError(err, "vault");
  }
}

export async function checkAccountFunded(
  address: string
): Promise<{ funded: boolean; xlmBalance: number }> {
  try {
    const res = await fetch(`${TESTNET_HORIZON_URL}/accounts/${address}`);
    if (!res.ok) {
      return { funded: false, xlmBalance: 0 };
    }
    const data = (await res.json()) as {
      balances?: Array<{ asset_type: string; balance: string }>;
    };
    const native = data.balances?.find((b) => b.asset_type === "native");
    const xlmBalance = native ? Number.parseFloat(native.balance) : 0;
    return {
      funded: true,
      xlmBalance: Number.isFinite(xlmBalance) ? xlmBalance : 0,
    };
  } catch {
    return { funded: false, xlmBalance: 0 };
  }
}

export async function fundTestnetAccount(address: string): Promise<void> {
  const res = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(address)}`
  );
  if (!res.ok) {
    const text = await res.text();
    if (!/createAccountAlreadyExist/i.test(text)) {
      throw new Error("Friendbot no pudo fondear la cuenta en este momento.");
    }
  }
}

export interface DecodedRawEventInput {
  id: string;
  ledger: number;
  topic0: string;
  topic1: unknown;
  value: Record<string, unknown> | null;
  txHash?: string;
}

/**
 * Pure event decoder supporting all 6 typed `#[contractevent]` variants across
 * `BovedaVaultContract` and `BovedaInvestorContract`.
 */
export function decodeVaultEvent(
  ev: DecodedRawEventInput
): VaultActivityEvent | null {
  const { id, ledger, topic0, topic1, value: val, txHash } = ev;
  if (!val) return null;
  const actor =
    typeof topic1 === "string" ? shortenAddress(topic1, 5, 4) : "Cuenta";

  if (topic0 === "yield_accrued") {
    const yieldAmt = BigInt(String(val.yield_amount ?? 0));
    const newPrice = BigInt(String(val.new_price_per_share ?? 10_000_000));
    const apyBps = Number(val.estimated_apy_bps ?? 0);
    return {
      id,
      ledger,
      source: "vault",
      kind: "accrue",
      headline: `accrue(+${formatXlm(yieldAmt)} XLM)`,
      detail: `Precio por share: ${formatSharePrice(newPrice)} XLM, APY ${formatApyPercent(apyBps)}`,
      txHash,
      priceAfterScaled: newPrice,
    };
  }

  if (topic0 === "invested") {
    const amount = BigInt(String(val.amount ?? 0));
    const shares = BigInt(String(val.shares_received ?? 0));
    const price = BigInt(String(val.price_per_share ?? 10_000_000));
    return {
      id,
      ledger,
      source: "investor",
      kind: "invest",
      headline: `${actor} invirtió ${formatXlm(amount)} XLM`,
      detail: `+${formatXlm(shares)} shares a ${formatSharePrice(price)} XLM/share`,
      txHash,
    };
  }

  if (topic0 === "redeemed") {
    const shares = BigInt(String(val.shares_burned ?? 0));
    const assets = BigInt(String(val.assets_received ?? 0));
    const price = BigInt(String(val.price_per_share ?? 10_000_000));
    return {
      id,
      ledger,
      source: "investor",
      kind: "withdraw",
      headline: `${actor} retiró ${formatXlm(assets)} XLM`,
      detail: `Quemó ${formatXlm(shares)} shares a ${formatSharePrice(price)} XLM/share`,
      txHash,
    };
  }

  if (topic0 === "deposited") {
    const assets = BigInt(String(val.assets ?? 0));
    const shares = BigInt(String(val.shares ?? 0));
    const price = BigInt(String(val.price_per_share ?? 10_000_000));
    return {
      id,
      ledger,
      source: "vault",
      kind: "invest",
      headline: `Depósito directo de ${actor} (${formatXlm(assets)} XLM)`,
      detail: `+${formatXlm(shares)} shares a ${formatSharePrice(price)} XLM/share`,
      txHash,
    };
  }

  if (topic0 === "withdrawn") {
    const shares = BigInt(String(val.shares ?? 0));
    const assets = BigInt(String(val.assets ?? 0));
    const price = BigInt(String(val.price_per_share ?? 10_000_000));
    return {
      id,
      ledger,
      source: "vault",
      kind: "withdraw",
      headline: `Retiro directo de ${actor} (${formatXlm(assets)} XLM)`,
      detail: `Quemó ${formatXlm(shares)} shares a ${formatSharePrice(price)} XLM/share`,
      txHash,
    };
  }

  if (topic0 === "pause_updated") {
    const paused = Boolean(val.paused);
    return {
      id,
      ledger,
      source: "vault",
      kind: "pause",
      headline: paused ? "Bóveda pausada por admin" : "Bóveda reanudada por admin",
      detail: `Admin ${actor}`,
      txHash,
    };
  }

  return null;
}

/**
 * Deduplicates cross-contract Vault `deposited`/`withdrawn` events that share the exact
 * same `txHash` as an Investor `invested`/`redeemed` event, while preserving direct Vault calls.
 */
export function deduplicateVaultEvents(
  events: VaultActivityEvent[]
): VaultActivityEvent[] {
  const investorTxHashes = new Set<string>();
  for (const ev of events) {
    if (ev.source === "investor" && ev.txHash) {
      investorTxHashes.add(ev.txHash);
    }
  }
  return events.filter((ev) => {
    if (
      ev.source === "vault" &&
      (ev.kind === "invest" || ev.kind === "withdraw") &&
      ev.txHash &&
      investorTxHashes.has(ev.txHash)
    ) {
      return false;
    }
    return true;
  });
}

function safeNative(scVal: StellarSdk.xdr.ScVal): unknown {
  try {
    return StellarSdk.scValToNative(scVal);
  } catch {
    return null;
  }
}

export async function fetchRecentVaultEvents(
  limit = 12
): Promise<VaultActivityEvent[]> {
  try {
    const server = new StellarSdk.rpc.Server(TESTNET_RPC_URL);
    const latest = await server.getLatestLedger();
    const startLedger = Math.max(1, latest.sequence - 10_000);

    const res = await server.getEvents({
      startLedger,
      filters: [
        {
          type: "contract",
          contractIds: [VAULT_CONTRACT_ID, INVESTOR_CONTRACT_ID],
        },
      ],
      limit: 60,
    });

    const decoded: VaultActivityEvent[] = [];

    for (const ev of res.events) {
      const topic0 = ev.topic?.[0] ? String(safeNative(ev.topic[0]) ?? "") : "";
      const topic1 = ev.topic?.[1] ? safeNative(ev.topic[1]) : null;
      const val = ev.value
        ? (safeNative(ev.value) as Record<string, unknown> | null)
        : null;
      const txHash = (ev as unknown as { txHash?: string }).txHash;

      const parsed = decodeVaultEvent({
        id: ev.id,
        ledger: ev.ledger,
        topic0,
        topic1,
        value: val,
        txHash,
      });
      if (parsed) {
        decoded.push(parsed);
      }
    }

    const deduped = deduplicateVaultEvents(decoded);
    deduped.sort((a, b) => b.ledger - a.ledger);
    return deduped.slice(0, limit);
  } catch {
    return [];
  }
}
