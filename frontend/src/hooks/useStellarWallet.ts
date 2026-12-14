import { useCallback, useEffect, useRef, useState } from "react";
import type { contract } from "@stellar/stellar-sdk";
import { NETWORK_PASSPHRASE } from "../lib/bovedaMeta";

type WalletKitModule = typeof import("@creit-tech/stellar-wallets-kit");

let kitModulePromise: Promise<WalletKitModule> | null = null;
let initialized = false;

async function loadWalletKit(): Promise<WalletKitModule> {
  if (!kitModulePromise) {
    kitModulePromise = Promise.all([
      import("@creit-tech/stellar-wallets-kit"),
      import("@creit-tech/stellar-wallets-kit/modules/utils"),
    ]).then(([kitMod, utilsMod]) => {
      if (!initialized && typeof window !== "undefined") {
        kitMod.StellarWalletsKit.init({
          modules: utilsMod.defaultModules(),
          network: kitMod.Networks.TESTNET,
        });
        initialized = true;
      }
      return kitMod;
    });
  }
  return kitModulePromise;
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === "string" && msg.trim().length > 0) return msg;
  }
  return "No se pudo conectar la wallet en Testnet.";
}

export function useStellarWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listenersBoundRef = useRef(false);
  const unsubRef = useRef<Array<() => void>>([]);

  const attachListeners = useCallback((kitMod: WalletKitModule) => {
    if (listenersBoundRef.current) return;
    listenersBoundRef.current = true;
    const { StellarWalletsKit, KitEventType } = kitMod;

    const unsubState = StellarWalletsKit.on(
      KitEventType.STATE_UPDATED,
      (event) => {
        if (event.payload.address) {
          setAddress(event.payload.address);
          try {
            setWalletName(StellarWalletsKit.selectedModule.productName);
          } catch {
            setWalletName("Wallet Testnet");
          }
        }
      }
    );

    const unsubDisconnect = StellarWalletsKit.on(
      KitEventType.DISCONNECT,
      () => {
        setAddress(null);
        setWalletName(null);
      }
    );

    unsubRef.current = [unsubState, unsubDisconnect];
  }, []);

  useEffect(() => {
    return () => {
      for (const unsub of unsubRef.current) {
        try {
          unsub();
        } catch {
          // Ignore cleanup errors
        }
      }
      unsubRef.current = [];
      listenersBoundRef.current = false;
    };
  }, []);

  const connect = useCallback(async () => {
    setError(null);
    setIsConnecting(true);
    try {
      const kitMod = await loadWalletKit();
      attachListeners(kitMod);
      const { StellarWalletsKit } = kitMod;
      const { address: connected } = await StellarWalletsKit.authModal();
      setAddress(connected);
      try {
        setWalletName(StellarWalletsKit.selectedModule.productName);
      } catch {
        setWalletName("Wallet Testnet");
      }
    } catch (err) {
      const msg = extractErrorMessage(err);
      if (!/closed|cancel/i.test(msg)) {
        setError(msg);
      }
    } finally {
      setIsConnecting(false);
    }
  }, [attachListeners]);

  const disconnect = useCallback(async () => {
    try {
      if (kitModulePromise) {
        const { StellarWalletsKit } = await kitModulePromise;
        await StellarWalletsKit.disconnect();
      }
    } catch {
      // Ignore disconnect errors
    }
    setAddress(null);
    setWalletName(null);
  }, []);

  const signTransaction: NonNullable<contract.ClientOptions["signTransaction"]> =
    useCallback(
      async (xdr: string) => {
        if (!address) {
          throw new Error("Conectá tu wallet en Testnet primero.");
        }
        const { StellarWalletsKit } = await loadWalletKit();
        const { signedTxXdr, signerAddress } =
          await StellarWalletsKit.signTransaction(xdr, {
            networkPassphrase: NETWORK_PASSPHRASE,
            address,
          });
        return {
          signedTxXdr,
          signerAddress: signerAddress ?? address,
        };
      },
      [address]
    );

  return {
    address,
    walletName,
    isConnecting,
    error,
    connect,
    disconnect,
    signTransaction,
    clearError: () => setError(null),
  };
}
