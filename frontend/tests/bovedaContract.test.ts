import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { StrKey } from "@stellar/stellar-sdk";
import {
  DEMO_ADMIN_ADDRESS,
  INVESTOR_CONTRACT_ID,
  NATIVE_XLM_SAC_ID,
  VAULT_CONTRACT_ID,
  mapContractError,
} from "../src/lib/bovedaContract.ts";

describe("bovedaContract Testnet configuration & error mapping", () => {
  it("contains valid Stellar Testnet Contract IDs and Admin StrKey", () => {
    assert.equal(StrKey.isValidContract(VAULT_CONTRACT_ID), true);
    assert.equal(StrKey.isValidContract(INVESTOR_CONTRACT_ID), true);
    assert.equal(StrKey.isValidContract(NATIVE_XLM_SAC_ID), true);
    assert.equal(StrKey.isValidEd25519PublicKey(DEMO_ADMIN_ADDRESS), true);
    assert.notEqual(VAULT_CONTRACT_ID, INVESTOR_CONTRACT_ID);
  });

  it("maps Investor and Vault Soroban error codes to clear Spanish messages", () => {
    const investorPaused = mapContractError("HostError: Error(Contract, #3)", "investor");
    assert.match(investorPaused.message, /rechazó el depósito/i);

    const vaultPaused = mapContractError("HostError: Error(Contract, #6)", "vault");
    assert.match(vaultPaused.message, /pausada/i);

    const authErr = mapContractError("HostError: Error(Auth, InvalidAction)", "vault");
    assert.match(authErr.message, /administradora/i);

    const userCancelled = mapContractError("User declined access", "investor");
    assert.match(userCancelled.message, /cancelada/i);
  });
});
