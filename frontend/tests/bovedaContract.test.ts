import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Keypair, StrKey, TransactionBuilder, Operation, Asset, Account } from "@stellar/stellar-sdk";
import {
  DEMO_ADMIN_ADDRESS,
  INVESTOR_CONTRACT_ID,
  NATIVE_XLM_SAC_ID,
  NETWORK_PASSPHRASE,
  VAULT_CONTRACT_ID,
  decodeVaultEvent,
  deduplicateVaultEvents,
  makeKeypairSigner,
  mapContractError,
  type VaultActivityEvent,
} from "../src/lib/bovedaContract.ts";

describe("bovedaContract Testnet configuration & error mapping", () => {
  it("contains valid Stellar Testnet Contract IDs and Admin StrKey", () => {
    assert.equal(StrKey.isValidContract(VAULT_CONTRACT_ID), true);
    assert.equal(StrKey.isValidContract(INVESTOR_CONTRACT_ID), true);
    assert.equal(StrKey.isValidContract(NATIVE_XLM_SAC_ID), true);
    assert.equal(StrKey.isValidEd25519PublicKey(DEMO_ADMIN_ADDRESS), true);
    assert.notEqual(VAULT_CONTRACT_ID, INVESTOR_CONTRACT_ID);
  });

  it("maps every InvestorError code (#1..#6) to clear Spanish messages", () => {
    const expectations: Array<[number, RegExp]> = [
      [1, /mayor a 0/i],
      [2, /suficientes shares/i],
      [3, /rechazó el depósito/i],
      [4, /rechazó el retiro/i],
      [5, /No se pudo leer/i],
      [6, /aritmético/i],
    ];
    for (const [code, pattern] of expectations) {
      const err = mapContractError(`HostError: Error(Contract, #${code})`, "investor");
      assert.match(err.message, pattern);
    }
  });

  it("maps every VaultError code (#1..#7) to clear Spanish messages", () => {
    const expectations: Array<[number, RegExp]> = [
      [1, /mayor a 0/i],
      [2, /Shares insuficientes/i],
      [3, /emitir shares/i],
      [4, /devolver activos/i],
      [5, /No hay shares activas/i],
      [6, /pausada/i],
      [7, /aritmético/i],
    ];
    for (const [code, pattern] of expectations) {
      const err = mapContractError(`HostError: Error(Contract, #${code})`, "vault");
      assert.match(err.message, pattern);
    }
  });

  it("maps Auth errors, insufficient balance, wallet cancel, and unknown errors", () => {
    const vaultAuth = mapContractError("HostError: Error(Auth, InvalidAction)", "vault");
    assert.match(vaultAuth.message, /administradora/i);

    const invAuth = mapContractError("HostError: Error(Auth, InvalidAction)", "investor");
    assert.match(invAuth.message, /autorización de firma/i);

    const lowBal = mapContractError("balance is not sufficient to spend", "investor");
    assert.match(lowBal.message, /Friendbot/i);

    const cancelled = mapContractError(new Error("User declined access"), "investor");
    assert.match(cancelled.message, /cancelada/i);

    const empty = mapContractError("", "investor");
    assert.match(empty.message, /Stellar Testnet/i);
  });
});

describe("decodeVaultEvent & deduplicateVaultEvents", () => {
  it("decodes yield_accrued with priceAfterScaled for the chart", () => {
    const ev = decodeVaultEvent({
      id: "ev-accrue",
      ledger: 1_500_000,
      topic0: "yield_accrued",
      topic1: DEMO_ADMIN_ADDRESS,
      value: {
        yield_amount: 50_000_000n,
        new_price_per_share: 10_500_000n,
        estimated_apy_bps: 6000,
      },
      txHash: "abc123",
    });
    assert.ok(ev);
    assert.equal(ev.kind, "accrue");
    assert.equal(ev.source, "vault");
    assert.equal(ev.headline, "accrue(+5.00 XLM)");
    assert.equal(ev.detail, "Precio por share: 1.0500 XLM, APY 60.00%");
    assert.equal(ev.priceAfterScaled, 10_500_000n);
  });

  it("decodes invested and redeemed Investor events cleanly", () => {
    const inv = decodeVaultEvent({
      id: "ev-inv",
      ledger: 1_499_990,
      topic0: "invested",
      topic1: DEMO_ADMIN_ADDRESS,
      value: {
        amount: 1_000_000_000n,
        shares_received: 1_000_000_000n,
        price_per_share: 10_000_000n,
      },
      txHash: "tx-inv",
    });
    assert.ok(inv);
    assert.equal(inv.source, "investor");
    assert.equal(inv.kind, "invest");
    assert.match(inv.headline, /invirtió 100\.00 XLM/);

    const red = decodeVaultEvent({
      id: "ev-red",
      ledger: 1_500_010,
      topic0: "redeemed",
      topic1: DEMO_ADMIN_ADDRESS,
      value: {
        shares_burned: 500_000_000n,
        assets_received: 525_000_000n,
        price_per_share: 10_500_000n,
      },
      txHash: "tx-red",
    });
    assert.ok(red);
    assert.equal(red.source, "investor");
    assert.equal(red.kind, "withdraw");
    assert.match(red.headline, /retiró 52\.50 XLM/);
  });

  it("decodes direct Vault deposited, withdrawn, and pause_updated events", () => {
    const dep = decodeVaultEvent({
      id: "ev-dep",
      ledger: 10,
      topic0: "deposited",
      topic1: DEMO_ADMIN_ADDRESS,
      value: {
        assets: 200_000_000n,
        shares: 200_000_000n,
        price_per_share: 10_000_000n,
      },
    });
    assert.ok(dep);
    assert.equal(dep.source, "vault");
    assert.equal(dep.kind, "invest");
    assert.match(dep.headline, /Depósito directo/);

    const wd = decodeVaultEvent({
      id: "ev-wd",
      ledger: 11,
      topic0: "withdrawn",
      topic1: DEMO_ADMIN_ADDRESS,
      value: {
        shares: 100_000_000n,
        assets: 105_000_000n,
        price_per_share: 10_500_000n,
      },
    });
    assert.ok(wd);
    assert.equal(wd.source, "vault");
    assert.equal(wd.kind, "withdraw");
    assert.match(wd.headline, /Retiro directo/);

    const paused = decodeVaultEvent({
      id: "ev-p1",
      ledger: 12,
      topic0: "pause_updated",
      topic1: DEMO_ADMIN_ADDRESS,
      value: { paused: true },
    });
    assert.equal(paused?.headline, "Bóveda pausada por admin");

    const resumed = decodeVaultEvent({
      id: "ev-p2",
      ledger: 13,
      topic0: "pause_updated",
      topic1: DEMO_ADMIN_ADDRESS,
      value: { paused: false },
    });
    assert.equal(resumed?.headline, "Bóveda reanudada por admin");
  });

  it("returns null for unknown topics or missing event payloads", () => {
    assert.equal(
      decodeVaultEvent({
        id: "x",
        ledger: 1,
        topic0: "unknown_event",
        topic1: null,
        value: { foo: 1 },
      }),
      null
    );
    assert.equal(
      decodeVaultEvent({
        id: "y",
        ledger: 1,
        topic0: "yield_accrued",
        topic1: null,
        value: null,
      }),
      null
    );
  });

  it("deduplicates cross-contract Vault events sharing txHash with Investor while keeping direct Vault calls", () => {
    const list: VaultActivityEvent[] = [
      {
        id: "1",
        ledger: 100,
        source: "investor",
        kind: "invest",
        headline: "Investor invest",
        detail: "",
        txHash: "same-tx",
      },
      {
        id: "2",
        ledger: 100,
        source: "vault",
        kind: "invest",
        headline: "Duplicate internal vault deposit",
        detail: "",
        txHash: "same-tx",
      },
      {
        id: "3",
        ledger: 101,
        source: "vault",
        kind: "invest",
        headline: "Direct vault deposit",
        detail: "",
        txHash: "direct-tx",
      },
      {
        id: "4",
        ledger: 102,
        source: "vault",
        kind: "accrue",
        headline: "accrue(+5.00 XLM)",
        detail: "",
        txHash: "accrue-tx",
      },
    ];

    const result = deduplicateVaultEvents(list);
    assert.deepEqual(
      result.map((e) => e.id),
      ["1", "3", "4"]
    );
  });
});

describe("ephemeral Testnet keypair signer", () => {
  it("signs a Stellar Testnet transaction XDR with the ephemeral Keypair", async () => {
    const kp = Keypair.random();
    const account = new Account(kp.publicKey(), "1");
    const tx = new TransactionBuilder(account, {
      fee: "100",
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        Operation.payment({
          destination: DEMO_ADMIN_ADDRESS,
          asset: Asset.native(),
          amount: "1",
        })
      )
      .setTimeout(30)
      .build();

    const signer = makeKeypairSigner(kp);
    const { signedTxXdr, signerAddress } = await signer(tx.toXDR());
    assert.equal(signerAddress, kp.publicKey());

    const parsed = TransactionBuilder.fromXDR(signedTxXdr, NETWORK_PASSPHRASE);
    assert.equal(parsed.signatures.length, 1);
  });
});
