import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Link2,
  ListChecks,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Terminal,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { YieldCurveChart } from "./components/YieldCurveChart";
import { useStellarWallet } from "./hooks/useStellarWallet";
import {
  DEMO_ADMIN_ADDRESS,
  DEMO_VIDEO_EMBED_URL,
  DEMO_VIDEO_URL,
  INITIAL_TESTNET_EVENTS,
  INITIAL_TESTNET_POSITION,
  INITIAL_TESTNET_VAULT_STATE,
  INVESTOR_CONTRACT_ID,
  INVESTOR_EXPERT_URL,
  INVESTOR_LAB_URL,
  NATIVE_XLM_SAC_ID,
  PRICE_SCALE,
  VAULT_CONTRACT_ID,
  VAULT_EXPERT_URL,
  VAULT_LAB_URL,
  accrueYieldTx,
  buildAuditSnapshot,
  buildPriceHistory,
  checkAccountFunded,
  computeJudgeChecklistStatus,
  computePostTradePreview,
  computeSolvencyStatus,
  computeVaultComposition,
  fetchPositionWithTelemetry,
  fetchRecentVaultEvents,
  fetchVaultOverview,
  filterVaultEvents,
  formatApyPercent,
  formatCpuInstructions,
  formatRawRpcInspection,
  formatResourceFeeXlm,
  formatSharePrice,
  formatXlm,
  fundTestnetAccount,
  investTx,
  isValidStellarAddress,
  parseAccountFromSearch,
  previewDepositShares,
  previewWithdrawAssets,
  setVaultPausedTx,
  shortenAddress,
  simulateAccrueImpact,
  simulateCrossContractError,
  stroopsToXlm,
  validateTradeInput,
  withdrawTx,
  xlmToStroops,
  type ActivityFilter,
  type RawPositionReport,
  type RawVaultState,
  type SorobanRpcTelemetry,
  type TryScenarioId,
  type TrySimulationResult,
  type TxPhase,
  type VaultActivityEvent,
} from "./lib/bovedaContract";

type ActionMode = "invest" | "withdraw";
type NavSectionId = "boveda" | "simulador" | "contratos" | "actividad" | "operar";

interface TracePulseState {
  step: 0 | 1 | 2 | 3 | 4;
  mode: "idle" | "running" | "ok" | "caught";
  caughtNode?: 3 | 4;
}

interface NoticeState {
  kind: "ok" | "warn" | "err";
  text: string;
  txHash?: string;
}

const INVEST_PRESETS = [10, 50, 100];

export default function App() {
  const wallet = useStellarWallet();

  const [vaultState, setVaultState] = useState<RawVaultState | null>(
    INITIAL_TESTNET_VAULT_STATE
  );
  const [vaultSacBalance, setVaultSacBalance] = useState<bigint | null>(
    INITIAL_TESTNET_VAULT_STATE.total_assets
  );
  const [investorCount, setInvestorCount] = useState<number>(1);
  const [position, setPosition] = useState<RawPositionReport | null>(
    INITIAL_TESTNET_POSITION
  );
  const [events, setEvents] = useState<VaultActivityEvent[]>(
    INITIAL_TESTNET_EVENTS
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [priceJumpPulse, setPriceJumpPulse] = useState<boolean>(false);
  const prevPriceRef = useRef<bigint | null>(null);

  const [trySimLoading, setTrySimLoading] = useState<TryScenarioId | null>(null);
  const [trySimResult, setTrySimResult] = useState<TrySimulationResult | null>(null);
  const [rpcTelemetry, setRpcTelemetry] = useState<SorobanRpcTelemetry | null>(null);
  const [showRpcPayload, setShowRpcPayload] = useState<boolean>(false);
  const [showDemoVideo, setShowDemoVideo] = useState<boolean>(false);
  const demoDialogRef = useRef<HTMLDialogElement | null>(null);
  const [showJudgeGuide, setShowJudgeGuide] = useState<boolean>(false);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const [judgeTraded, setJudgeTraded] = useState<boolean>(false);
  const [judgeVerified, setJudgeVerified] = useState<boolean>(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [activeNav, setActiveNav] = useState<NavSectionId>("boveda");
  const [spotlightSection, setSpotlightSection] = useState<NavSectionId | null>(null);
  const spotlightTimerRef = useRef<number | null>(null);
  const navLockUntilRef = useRef<number>(0);

  const [tracePulse, setTracePulse] = useState<TracePulseState>({
    step: 0,
    mode: "idle",
  });
  const traceTimersRef = useRef<number[]>([]);

  const [inspectAddress, setInspectAddress] = useState<string>(() => {
    if (typeof window === "undefined") return DEMO_ADMIN_ADDRESS;
    return parseAccountFromSearch(window.location.search) ?? DEMO_ADMIN_ADDRESS;
  });
  const [inspectDraft, setInspectDraft] = useState<string>(() => {
    if (typeof window === "undefined") return DEMO_ADMIN_ADDRESS;
    return parseAccountFromSearch(window.location.search) ?? DEMO_ADMIN_ADDRESS;
  });
  const [showInspector, setShowInspector] = useState<boolean>(false);

  const [walletBalance, setWalletBalance] = useState<{
    funded: boolean;
    xlmBalance: number;
  } | null>(null);

  const [actionMode, setActionMode] = useState<ActionMode>("invest");
  const [amountInput, setAmountInput] = useState<string>("100.00");
  const [simYieldXlm, setSimYieldXlm] = useState<number>(5);
  const [adminYieldInput, setAdminYieldInput] = useState<string>("5");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [autoSync, setAutoSync] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [txPhase, setTxPhase] = useState<TxPhase | null>(null);
  const [isFunding, setIsFunding] = useState<boolean>(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeAddress = wallet.address ?? inspectAddress;

  useEffect(() => {
    if (wallet.address) {
      setInspectAddress(wallet.address);
      setInspectDraft(wallet.address);
      setShowInspector(false);
    }
  }, [wallet.address]);

  const refreshAll = useCallback(async (targetAddr: string) => {
    setIsLoading(true);
    try {
      const [overview, posRes, recentEvents] = await Promise.all([
        fetchVaultOverview(),
        fetchPositionWithTelemetry(targetAddr),
        fetchRecentVaultEvents(10),
      ]);
      const nextPrice = overview.vault.price_per_share;
      if (prevPriceRef.current !== null && nextPrice > prevPriceRef.current) {
        const prevStr = formatSharePrice(prevPriceRef.current);
        const nextStr = formatSharePrice(nextPrice);
        setPriceJumpPulse(true);
        window.setTimeout(() => setPriceJumpPulse(false), 2600);
        setNotice({
          kind: "ok",
          text: `Rendimiento detectado en cadena: precio por share subió de ${prevStr} a ${nextStr} XLM.`,
        });
      }
      prevPriceRef.current = nextPrice;

      setVaultState(overview.vault);
      setVaultSacBalance(overview.vaultSacBalance);
      setInvestorCount(overview.investorCount);
      setPosition(posRes.report);
      setRpcTelemetry((prev) => prev ?? posRes.telemetry ?? overview.telemetry);
      if (recentEvents.length > 0) {
        setEvents(recentEvents);
      }
      setLastUpdatedAt(new Date());
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo leer el estado actual en Stellar Testnet. Intentá actualizar.";
      setNotice({ kind: "err", text: msg });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll(activeAddress);
  }, [activeAddress, refreshAll]);

  useEffect(() => {
    if (!autoSync) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && !isSubmitting) {
        void refreshAll(activeAddress);
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [activeAddress, autoSync, isSubmitting, refreshAll]);

  useEffect(() => {
    if (!wallet.address) {
      setWalletBalance(null);
      return;
    }
    let cancelled = false;
    void checkAccountFunded(wallet.address).then((res) => {
      if (!cancelled) setWalletBalance(res);
    });
    return () => {
      cancelled = true;
    };
  }, [wallet.address]);

  const isAdminWallet = Boolean(
    wallet.address &&
      vaultState &&
      wallet.address.toUpperCase() === vaultState.admin.toUpperCase()
  );

  const parsedInputNumber = useMemo(() => {
    const num = Number.parseFloat(amountInput);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [amountInput]);

  const parsedInputStroops = useMemo(() => {
    if (parsedInputNumber <= 0) return 0n;
    try {
      return xlmToStroops(parsedInputNumber);
    } catch {
      return 0n;
    }
  }, [parsedInputNumber]);

  const actionPreview = useMemo(() => {
    if (!vaultState || parsedInputStroops <= 0n) return 0n;
    if (actionMode === "invest") {
      return previewDepositShares(
        parsedInputStroops,
        vaultState.total_assets,
        vaultState.total_shares
      );
    }
    return previewWithdrawAssets(
      parsedInputStroops,
      vaultState.total_assets,
      vaultState.total_shares
    );
  }, [actionMode, parsedInputStroops, vaultState]);

  const accrueSimulation = useMemo(() => {
    const yieldStroops = xlmToStroops(simYieldXlm);
    if (!vaultState || !position) {
      return {
        nextPriceScaled: BigInt(PRICE_SCALE),
        nextUserValue: 0n,
        userDelta: 0n,
      };
    }
    return simulateAccrueImpact(
      position.shares,
      vaultState.total_assets,
      vaultState.total_shares,
      yieldStroops
    );
  }, [position, simYieldXlm, vaultState]);

  const historyPoints = useMemo(
    () =>
      buildPriceHistory(
        events,
        vaultState?.price_per_share ?? BigInt(PRICE_SCALE)
      ),
    [events, vaultState]
  );

  const solvency = useMemo(
    () =>
      computeSolvencyStatus(
        vaultSacBalance,
        vaultState?.total_assets ?? 0n
      ),
    [vaultSacBalance, vaultState]
  );

  const vaultComposition = useMemo(
    () =>
      computeVaultComposition(
        vaultState?.total_assets ?? 0n,
        vaultState?.total_yield_accrued ?? 0n,
        position?.shares ?? 0n,
        vaultState?.total_shares ?? 0n
      ),
    [position, vaultState]
  );

  const postTradePreview = useMemo(
    () =>
      computePostTradePreview({
        mode: actionMode,
        currentPositionStroops: position?.current_value ?? 0n,
        userSharesStroops: position?.shares ?? 0n,
        inputStroops: parsedInputStroops,
        estimatedOutputStroops: actionPreview,
      }),
    [actionMode, actionPreview, parsedInputStroops, position]
  );

  const filteredEvents = useMemo(
    () => filterVaultEvents(events, activityFilter),
    [activityFilter, events]
  );

  const judgeGuide = useMemo(
    () =>
      computeJudgeChecklistStatus({
        walletReady: Boolean(wallet.address),
        tradedOnChain: judgeTraded,
        verifiedMechanism: judgeVerified || trySimResult !== null,
      }),
    [judgeTraded, judgeVerified, trySimResult, wallet.address]
  );

  const rawRpcJson = useMemo(
    () =>
      showRpcPayload
        ? formatRawRpcInspection({
            vaultState,
            position,
            telemetry: rpcTelemetry,
          })
        : "",
    [position, rpcTelemetry, showRpcPayload, vaultState]
  );

  const clearTraceTimers = useCallback(() => {
    for (const id of traceTimersRef.current) {
      window.clearTimeout(id);
    }
    traceTimersRef.current = [];
  }, []);

  const triggerTraceCascade = useCallback(
    (finalMode: "ok" | "caught", caughtNode?: 3 | 4) => {
      clearTraceTimers();
      setTracePulse({ step: 1, mode: "running" });
      const t1 = window.setTimeout(() => setTracePulse({ step: 2, mode: "running" }), 110);
      const t2 = window.setTimeout(
        () =>
          setTracePulse({
            step: 3,
            mode: finalMode === "caught" && caughtNode === 3 ? "caught" : "running",
            caughtNode,
          }),
        230
      );
      traceTimersRef.current.push(t1, t2);
      if (finalMode === "ok" || caughtNode === 4) {
        const t3 = window.setTimeout(
          () =>
            setTracePulse({
              step: 4,
              mode: finalMode,
              caughtNode,
            }),
          360
        );
        traceTimersRef.current.push(t3);
      }
      const tReset = window.setTimeout(
        () => setTracePulse({ step: 0, mode: "idle" }),
        finalMode === "ok" ? 2800 : 4200
      );
      traceTimersRef.current.push(tReset);
    },
    [clearTraceTimers]
  );

  useEffect(() => {
    return () => {
      clearTraceTimers();
      if (spotlightTimerRef.current !== null) {
        window.clearTimeout(spotlightTimerRef.current);
      }
    };
  }, [clearTraceTimers]);

  useEffect(() => {
    const ids: NavSectionId[] = ["boveda", "simulador", "contratos", "actividad"];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0 || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < navLockUntilRef.current) return;
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          const id = visible[0].target.id as NavSectionId;
          if (ids.includes(id)) {
            setActiveNav(id);
          }
        }
      },
      { rootMargin: "-22% 0px -48% 0px", threshold: [0.15, 0.4, 0.7] }
    );

    for (const el of elements) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const handleNavigateSection = (
    sectionId: NavSectionId,
    e?: React.MouseEvent<HTMLAnchorElement>
  ) => {
    e?.preventDefault();
    setActiveNav(sectionId);
    navLockUntilRef.current = Date.now() + 750;

    const target = document.getElementById(sectionId);
    if (target) {
      target.scrollIntoView({
        behavior: "smooth",
        block: sectionId === "boveda" ? "start" : "center",
      });
    }

    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    setSpotlightSection(null);
    window.requestAnimationFrame(() => {
      setSpotlightSection(sectionId);
    });
    spotlightTimerRef.current = window.setTimeout(() => {
      setSpotlightSection(null);
      spotlightTimerRef.current = null;
    }, 1500);
  };

  const tradeValidation = useMemo(
    () =>
      validateTradeInput({
        mode: actionMode,
        rawInput: amountInput,
        walletConnected: Boolean(wallet.address),
        walletBalanceXlm: walletBalance ? walletBalance.xlmBalance : null,
        userSharesStroops: position?.shares ?? 0n,
        vaultPaused: Boolean(vaultState?.paused),
        estimatedOutputStroops: actionPreview,
      }),
    [
      actionMode,
      actionPreview,
      amountInput,
      position,
      vaultState,
      wallet.address,
      walletBalance,
    ]
  );

  const profitPct = useMemo(() => {
    if (!position || position.total_deposited <= 0n) return 0;
    return (Number(position.profit) / Number(position.total_deposited)) * 100;
  }, [position]);

  const sharePriceDeltaPct = useMemo(() => {
    if (!vaultState) return 0;
    return (
      ((Number(vaultState.price_per_share) - PRICE_SCALE) / PRICE_SCALE) * 100
    );
  }, [vaultState]);

  const syncLabel = useMemo(() => {
    if (isLoading && !lastUpdatedAt) return "Sincronizando con Testnet";
    if (!lastUpdatedAt) return "Datos de Testnet";
    return `Sincronizado ${lastUpdatedAt.toLocaleTimeString("es-CR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })}`;
  }, [isLoading, lastUpdatedAt]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleFundFriendbot = async () => {
    if (!wallet.address) return;
    setIsFunding(true);
    setNotice(null);
    try {
      await fundTestnetAccount(wallet.address);
      const next = await checkAccountFunded(wallet.address);
      setWalletBalance(next);
      setNotice({
        kind: "ok",
        text: "Cuenta fondeada con 10,000 XLM de prueba vía Friendbot.",
      });
    } catch (err) {
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Friendbot no respondió. Intentá de nuevo.",
      });
    } finally {
      setIsFunding(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowInspector(false);
        setShowJudgeGuide(false);
        setNotice(null);
        wallet.clearError();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [wallet]);

  useEffect(() => {
    if (!showJudgeGuide || typeof document === "undefined") return;
    const onPointerDown = (e: MouseEvent) => {
      if (guideRef.current && !guideRef.current.contains(e.target as Node)) {
        setShowJudgeGuide(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [showJudgeGuide]);

  useEffect(() => {
    const dialog = demoDialogRef.current;
    if (!dialog) return;
    if (showDemoVideo) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showDemoVideo]);

  const handleDemoDialogClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    // Fallback for browsers without native HTMLDialogElement closedby="any" support (e.g. Safari)
    if (typeof HTMLDialogElement !== "undefined" && "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const dialog = demoDialogRef.current;
    if (!dialog || e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const isInside =
      rect.top <= e.clientY &&
      e.clientY <= rect.top + rect.height &&
      rect.left <= e.clientX &&
      e.clientX <= rect.left + rect.width;
    if (!isInside) {
      dialog.close();
    }
  };

  const syncAccountQueryParam = useCallback((addr: string) => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (addr && addr !== DEMO_ADMIN_ADDRESS) {
        url.searchParams.set("account", addr);
      } else {
        url.searchParams.delete("account");
      }
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const handleTxPhase = useCallback(
    (phase: TxPhase) => {
      setTxPhase(phase);
      clearTraceTimers();
      if (phase === "simulating") {
        setTracePulse({ step: 2, mode: "running" });
      } else if (phase === "signing") {
        setTracePulse({ step: 3, mode: "running" });
      } else if (phase === "confirming") {
        setTracePulse({ step: 4, mode: "running" });
      }
    },
    [clearTraceTimers]
  );

  const handleShareAccountLink = async () => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("account", activeAddress);
    await handleCopy("share-link", url.toString());
  };

  const handleExportAuditJson = () => {
    if (typeof window === "undefined") return;
    const json = buildAuditSnapshot({
      account: activeAddress,
      vaultState,
      position,
      solvency,
      composition: vaultComposition,
      events,
    });
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `boveda-auditoria-${activeAddress.slice(0, 6).toLowerCase()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setNotice({
      kind: "ok",
      text: "Reporte JSON de auditoría descargado con estado del Vault, solvencia SAC y eventos.",
    });
  };

  const handleJumpToOrder = (mode: ActionMode) => {
    setActionMode(mode);
    const el = document.getElementById("operar");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    if (spotlightTimerRef.current !== null) {
      window.clearTimeout(spotlightTimerRef.current);
    }
    setSpotlightSection(null);
    window.requestAnimationFrame(() => setSpotlightSection("operar"));
    spotlightTimerRef.current = window.setTimeout(() => {
      setSpotlightSection(null);
      spotlightTimerRef.current = null;
    }, 1500);
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet.address) {
      await wallet.connect();
      return;
    }
    if (!tradeValidation.valid) {
      setNotice({
        kind: "err",
        text: tradeValidation.reason ?? "Revisá el monto antes de continuar.",
      });
      return;
    }

    setIsSubmitting(true);
    setTxPhase("simulating");
    setNotice(null);
    try {
      if (actionMode === "invest") {
        const { sharesReceived, txHash, telemetry } = await investTx(
          wallet.address,
          parsedInputStroops,
          wallet.signTransaction,
          handleTxPhase
        );
        setRpcTelemetry(telemetry);
        setJudgeTraded(true);
        setNotice({
          kind: "ok",
          text: `Invertidos ${parsedInputNumber.toFixed(2)} XLM. Recibiste ${formatXlm(sharesReceived, 4)} shares.`,
          txHash,
        });
      } else {
        const { assetsReceived, txHash, telemetry } = await withdrawTx(
          wallet.address,
          parsedInputStroops,
          wallet.signTransaction,
          handleTxPhase
        );
        setRpcTelemetry(telemetry);
        setJudgeTraded(true);
        setNotice({
          kind: "ok",
          text: `Retirados ${formatXlm(assetsReceived)} XLM a tu cuenta en Testnet.`,
          txHash,
        });
      }

      triggerTraceCascade("ok");
      await Promise.all([
        refreshAll(wallet.address),
        checkAccountFunded(wallet.address).then(setWalletBalance),
      ]);
    } catch (err) {
      setTracePulse({ step: 0, mode: "idle" });
      setNotice({
        kind: "err",
        text:
          err instanceof Error
            ? err.message
            : "La transacción no se completó. Revisá tu saldo en Testnet y volvé a intentar.",
      });
    } finally {
      setIsSubmitting(false);
      setTxPhase(null);
    }
  };

  const handleAdminAccrue = async () => {
    if (!wallet.address) return;
    const yieldNum = Number.parseFloat(adminYieldInput);
    if (!Number.isFinite(yieldNum) || yieldNum <= 0) {
      setNotice({ kind: "err", text: "Ingresá un rendimiento en XLM mayor que 0." });
      return;
    }
    setIsSubmitting(true);
    setTxPhase("simulating");
    setNotice(null);
    try {
      const yieldStroops = xlmToStroops(yieldNum);
      const { newPriceScaled, txHash, telemetry } = await accrueYieldTx(
        wallet.address,
        yieldStroops,
        wallet.signTransaction,
        handleTxPhase
      );
      setRpcTelemetry(telemetry);
      setJudgeVerified(true);
      setNotice({
        kind: "ok",
        text: `Distribuidos +${yieldNum.toFixed(2)} XLM. El precio por share subió a ${formatSharePrice(newPriceScaled)} XLM.`,
        txHash,
      });
      triggerTraceCascade("ok");
      await Promise.all([
        refreshAll(activeAddress),
        checkAccountFunded(wallet.address).then(setWalletBalance),
      ]);
    } catch (err) {
      setTracePulse({ step: 0, mode: "idle" });
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "No se pudo distribuir el rendimiento.",
      });
    } finally {
      setIsSubmitting(false);
      setTxPhase(null);
    }
  };

  const handleTogglePause = async () => {
    if (!wallet.address || !vaultState) return;
    setIsSubmitting(true);
    setTxPhase("simulating");
    setNotice(null);
    try {
      const nextPaused = !vaultState.paused;
      const { txHash } = await setVaultPausedTx(
        wallet.address,
        nextPaused,
        wallet.signTransaction,
        handleTxPhase
      );
      setNotice({
        kind: nextPaused ? "warn" : "ok",
        text: nextPaused
          ? "Bóveda pausada. Los nuevos depósitos se rechazarán de forma controlada en try_deposit()."
          : "Bóveda reanudada y lista para recibir inversiones.",
        txHash,
      });
      triggerTraceCascade("ok");
      await refreshAll(activeAddress);
    } catch (err) {
      setTracePulse({ step: 0, mode: "idle" });
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "No se pudo cambiar el estado de pausa.",
      });
    } finally {
      setIsSubmitting(false);
      setTxPhase(null);
    }
  };

  const handleInspectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inspectDraft.trim();
    if (isValidStellarAddress(cleaned)) {
      setInspectAddress(cleaned);
      syncAccountQueryParam(cleaned);
      setShowInspector(false);
      setNotice(null);
    } else {
      setNotice({
        kind: "err",
        text: "Pegá una dirección Stellar válida (empieza con G y tiene 56 caracteres).",
      });
    }
  };

  const handleRunTrySimulation = async (scenario: TryScenarioId) => {
    setTrySimLoading(scenario);
    clearTraceTimers();
    setTracePulse({ step: 1, mode: "running" });
    const tRun = window.setTimeout(() => setTracePulse({ step: 2, mode: "running" }), 120);
    traceTimersRef.current.push(tRun);
    try {
      const res = await simulateCrossContractError(scenario, activeAddress);
      setTrySimResult(res);
      setJudgeVerified(true);
      if (res.telemetry) {
        setRpcTelemetry(res.telemetry);
      }
      triggerTraceCascade(
        "caught",
        scenario === "non_admin_accrue" ? 4 : 3
      );
    } finally {
      setTrySimLoading(null);
    }
  };

  const handleMaxInvest = () => {
    if (walletBalance && walletBalance.xlmBalance > 2) {
      const safeMax = Math.max(0.1, walletBalance.xlmBalance - 2);
      setAmountInput(safeMax.toFixed(2));
    } else {
      setAmountInput("250.00");
    }
  };

  const primaryActionLabel = (() => {
    if (!wallet.address) return "Conectar wallet para operar";
    if (isSubmitting) {
      if (txPhase === "simulating") return "1/3 Simulando en RPC...";
      if (txPhase === "signing") return "2/3 Firmando transacción...";
      return "3/3 Confirmando en ledger...";
    }
    if (actionMode === "invest") {
      if (vaultState?.paused) return "Bóveda pausada";
      return parsedInputNumber > 0
        ? `Invertir ${parsedInputNumber.toFixed(2)} XLM`
        : "Invertir XLM";
    }
    return parsedInputNumber > 0
      ? `Retirar ${parsedInputNumber.toFixed(2)} shares`
      : "Retirar shares";
  })();

  const cliAccrueCommand = `stellar contract invoke --id ${VAULT_CONTRACT_ID} --source vaca-deployer --network testnet -- accrue --yield_amount 50000000`;

  return (
    <div className="desk-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2.75L20 7.35V16.65L12 21.25L4 16.65V7.35L12 2.75Z"
                  stroke="#f2f4f7"
                  strokeWidth="1.65"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 7.5L15.9 9.75V14.25L12 16.5L8.1 14.25V9.75L12 7.5Z"
                  stroke="#28b873"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="1.4" fill="#f2f4f7" />
              </svg>
            </div>
            <h1 className="brand-title">Bóveda Pura Vida</h1>
            <span className="net-status">
              <span
                className={`status-dot ${vaultState?.paused ? "status-dot--paused" : ""}`}
              />
              <span>{vaultState?.paused ? "Bóveda pausada" : "Stellar Testnet"}</span>
            </span>
          </div>

          <nav className="topbar-nav" aria-label="Navegación principal">
            {(
              [
                { id: "boveda", label: "Bóveda" },
                { id: "simulador", label: "Simulador" },
                { id: "contratos", label: "Contratos" },
                { id: "actividad", label: "Actividad" },
              ] as const
            ).map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={`nav-link ${activeNav === item.id ? "nav-link--active" : ""}`}
                aria-current={activeNav === item.id ? "location" : undefined}
                onClick={(e) => handleNavigateSection(item.id, e)}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-demo"
              onClick={() => setShowDemoVideo(true)}
              title="Ver video demo de 47 segundos (flujo real en Stellar Testnet)"
            >
              <Play size={13} />
              <span>Demo</span>
            </button>

            <div className="guide-anchor" ref={guideRef}>
              <button
                type="button"
                className={`btn btn-guide tabular ${judgeGuide.completedCount === judgeGuide.totalCount ? "btn-guide--done" : ""}`}
                onClick={() => setShowJudgeGuide((v) => !v)}
                aria-expanded={showJudgeGuide}
                aria-haspopup="dialog"
                title="Guía rápida de evaluación en 3 pasos (para el jurado)"
              >
                <ListChecks size={14} />
                <span>
                  Guía {judgeGuide.completedCount}/{judgeGuide.totalCount}
                </span>
              </button>

              {showJudgeGuide && (
                <div className="guide-popover" role="dialog" aria-label="Recorrido rápido de evaluación">
                  <div className="guide-pop-head">
                    <span className="guide-pop-title">Evaluación rápida en Testnet</span>
                    <span className="guide-pop-count tabular">
                      {judgeGuide.completedCount}/{judgeGuide.totalCount}
                    </span>
                  </div>
                  <ol className="guide-steps">
                    <li className={`guide-step ${judgeGuide.walletReady ? "guide-step--done" : ""}`}>
                      <span className="guide-check">
                        {judgeGuide.walletReady ? <Check size={11} /> : "1"}
                      </span>
                      <div className="guide-step-body">
                        <div className="guide-step-title">Cuenta Testnet lista</div>
                        <div className="guide-step-sub">
                          {judgeGuide.walletReady
                            ? "Conectada y lista para firmar."
                            : "Creá una cuenta efímera fondeada en 1 clic."}
                        </div>
                      </div>
                      {!judgeGuide.walletReady && (
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={wallet.isCreatingEphemeral}
                          onClick={() => {
                            setShowJudgeGuide(false);
                            void wallet.connectEphemeral();
                          }}
                        >
                          1 clic
                        </button>
                      )}
                    </li>

                    <li className={`guide-step ${judgeGuide.tradedOnChain ? "guide-step--done" : ""}`}>
                      <span className="guide-check">
                        {judgeGuide.tradedOnChain ? <Check size={11} /> : "2"}
                      </span>
                      <div className="guide-step-body">
                        <div className="guide-step-title">Invertir vía BovedaInvestor</div>
                        <div className="guide-step-sub">
                          {judgeGuide.tradedOnChain
                            ? "Tx cross-contract confirmada en ledger."
                            : "Ejecutá invest() para recibir shares."}
                        </div>
                      </div>
                      {!judgeGuide.tradedOnChain && (
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => {
                            setShowJudgeGuide(false);
                            handleNavigateSection("operar");
                          }}
                        >
                          Ir
                        </button>
                      )}
                    </li>

                    <li className={`guide-step ${judgeGuide.verifiedMechanism ? "guide-step--done" : ""}`}>
                      <span className="guide-check">
                        {judgeGuide.verifiedMechanism ? <Check size={11} /> : "3"}
                      </span>
                      <div className="guide-step-body">
                        <div className="guide-step-title">Validar try_* o simular accrue</div>
                        <div className="guide-step-sub">
                          {judgeGuide.verifiedMechanism
                            ? "Manejo de errores / rendimiento comprobado."
                            : "Probá la captura de errores en RPC sin gas."}
                        </div>
                      </div>
                      {!judgeGuide.verifiedMechanism && (
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={trySimLoading !== null}
                          onClick={() => {
                            setShowJudgeGuide(false);
                            handleNavigateSection("contratos");
                            void handleRunTrySimulation("insufficient_shares");
                          }}
                        >
                          Probar
                        </button>
                      )}
                    </li>
                  </ol>
                </div>
              )}
            </div>

            <button
              type="button"
              className={`btn btn-autosync ${autoSync ? "btn-autosync--on" : ""}`}
              onClick={() => setAutoSync((v) => !v)}
              aria-pressed={autoSync}
              title={
                autoSync
                  ? "Auto-actualización cada 20s activa (clic para pausar)"
                  : "Auto-actualización pausada (clic para activar)"
              }
            >
              <span className={`sync-dot ${autoSync ? "sync-dot--on" : ""}`} />
              <span>{autoSync ? "Auto 20s" : "Manual"}</span>
            </button>

            <button
              type="button"
              className="btn btn-icon"
              onClick={() => void refreshAll(activeAddress)}
              disabled={isLoading}
              aria-label="Actualizar datos desde Stellar Testnet"
              title="Actualizar datos desde Stellar Testnet"
            >
              <RefreshCw size={15} className={isLoading ? "icon-spin" : ""} />
            </button>

            {wallet.address ? (
              <>
                <div className="wallet-readout">
                  {wallet.walletMode === "ephemeral" ? (
                    <span className="ephemeral-tag">Efímera</span>
                  ) : (
                    <Wallet size={14} />
                  )}
                  <button
                    type="button"
                    className="wallet-addr-btn mono"
                    onClick={() => void handleCopy("wallet-addr", wallet.address!)}
                    title="Copiar dirección pública"
                  >
                    <span>{shortenAddress(wallet.address, 4, 4)}</span>
                    {copiedId === "wallet-addr" ? (
                      <Check size={11} className="wallet-copied-icon" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                  <a
                    href={`https://stellar.expert/explorer/testnet/account/${wallet.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className="wallet-ext-link"
                    title="Ver cuenta en Stellar Expert"
                    aria-label="Ver cuenta en Stellar Expert"
                  >
                    <ExternalLink size={12} />
                  </a>
                  {walletBalance && (
                    <span className="wallet-bal tabular">
                      {walletBalance.xlmBalance.toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      XLM
                    </span>
                  )}
                </div>

                {wallet.walletMode === "ephemeral" && (
                  <button
                    type="button"
                    className="btn btn-icon"
                    onClick={() => void wallet.rotateEphemeral()}
                    disabled={wallet.isCreatingEphemeral || isSubmitting}
                    aria-label="Generar nueva cuenta efímera en Testnet"
                    title="Generar nueva cuenta efímera en Testnet (probar 2do inversor)"
                  >
                    <RotateCcw
                      size={14}
                      className={wallet.isCreatingEphemeral ? "icon-spin" : ""}
                    />
                  </button>
                )}

                {walletBalance &&
                  (!walletBalance.funded || walletBalance.xlmBalance < 20) && (
                    <button
                      type="button"
                      className="btn btn-amber"
                      onClick={() => void handleFundFriendbot()}
                      disabled={isFunding}
                    >
                      <Coins size={14} />
                      <span>{isFunding ? "Fondeando..." : "Fondear XLM"}</span>
                    </button>
                  )}

                <button
                  type="button"
                  className="btn btn-icon"
                  onClick={() => void wallet.disconnect()}
                  aria-label="Desconectar wallet"
                  title="Desconectar wallet"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-ephemeral"
                  onClick={() => void wallet.connectEphemeral()}
                  disabled={wallet.isCreatingEphemeral || wallet.isConnecting}
                  title="Genera y fondea automáticamente una cuenta efímera en Stellar Testnet con Friendbot para probar sin Freighter"
                >
                  <Zap size={13} />
                  <span>
                    {wallet.isCreatingEphemeral
                      ? "Fondeando Testnet..."
                      : "Probar sin wallet"}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void wallet.connect()}
                  disabled={wallet.isConnecting || wallet.isCreatingEphemeral}
                >
                  <Wallet size={14} />
                  <span>
                    {wallet.isConnecting ? "Conectando..." : "Conectar wallet"}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      {(wallet.error || notice) && (
        <div className="notice-wrap">
          {wallet.error && (
            <div className="notice-bar notice-bar--err" role="alert">
              <div className="notice-content">
                <AlertCircle size={15} />
                <span>{wallet.error}</span>
              </div>
              <button
                type="button"
                className="notice-close"
                onClick={wallet.clearError}
              >
                Cerrar
              </button>
            </div>
          )}

          {notice && (
            <div
              className={`notice-bar notice-bar--${notice.kind}`}
              role={notice.kind === "err" ? "alert" : "status"}
            >
              <div className="notice-content">
                {notice.kind === "ok" ? (
                  <CheckCircle2 size={15} />
                ) : (
                  <AlertCircle size={15} />
                )}
                <span>{notice.text}</span>
                {notice.txHash && (
                  <a
                    href={`https://stellar.expert/explorer/testnet/tx/${notice.txHash}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mono"
                  >
                    Ver transacción ({notice.txHash.slice(0, 8)}…)
                  </a>
                )}
              </div>
              <button
                type="button"
                className="notice-close"
                onClick={() => setNotice(null)}
              >
                Cerrar
              </button>
            </div>
          )}
        </div>
      )}

      <main className="desk-container">
        <section className="desk-split" aria-label="Mesa principal de la bóveda">
          {/* LEFT OPEN STAGE: Position + Share Price & APY + Interactive Curve */}
          <div
            className={`yield-plane ${spotlightSection === "boveda" ? "section-spotlight" : ""}`}
            id="boveda"
          >
            <div>
              <div className="stage-header">
                <div className="position-lead">
                  <div className="position-eyeline">
                    <span>Tu posición en la bóveda</span>
                    {!wallet.address && (
                      <button
                        type="button"
                        className="inline-link-btn"
                        onClick={() => setShowInspector((v) => !v)}
                      >
                        {showInspector
                          ? "Cerrar consulta"
                          : `Cuenta ${activeAddress === DEMO_ADMIN_ADDRESS ? "demo " : ""}${shortenAddress(activeAddress, 4, 4)}`}
                      </button>
                    )}
                    <button
                      type="button"
                      className="inline-share-btn"
                      onClick={() => void handleShareAccountLink()}
                      title="Copiar enlace directo a esta posición (?account=...)"
                    >
                      {copiedId === "share-link" ? (
                        <>
                          <Check size={11} />
                          <span>Enlace copiado</span>
                        </>
                      ) : (
                        <>
                          <Link2 size={11} />
                          <span>Compartir</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="position-figure-row">
                    <div
                      className={`position-figure tabular ${priceJumpPulse ? "price-pulse" : ""}`}
                    >
                      {position ? formatXlm(position.current_value) : "0.00"}
                      <span className="position-unit">XLM</span>
                    </div>
                    <span
                      className={`delta-badge tabular ${
                        !position || position.profit <= 0n ? "delta-badge--flat" : ""
                      }`}
                    >
                      {position && position.profit >= 0n ? "+" : ""}
                      {position ? formatXlm(position.profit) : "0.00"} XLM (
                      {profitPct >= 0 ? "+" : ""}
                      {profitPct.toFixed(2)}%)
                    </span>
                  </div>

                  <div className="position-sub tabular">
                    <span>
                      {position ? formatXlm(position.shares, 4) : "0.0000"} shares acreditadas
                    </span>
                    <span>{syncLabel}</span>
                  </div>
                </div>

                <div className="headline-rates" aria-label="Tasas actuales de la bóveda">
                  <div className="rate-stat">
                    <span className="rate-label">Precio por share</span>
                    <span
                      className={`rate-value tabular ${priceJumpPulse ? "price-pulse" : ""}`}
                    >
                      {vaultState
                        ? `${formatSharePrice(vaultState.price_per_share)} XLM`
                        : "1.0000 XLM"}
                    </span>
                    <span className="rate-sub tabular">
                      {sharePriceDeltaPct >= 0 ? "+" : ""}
                      {sharePriceDeltaPct.toFixed(2)}% desde 1.0000
                    </span>
                  </div>

                  <div
                    className="rate-stat"
                    title="APY anualizado on-chain desde el último accrue() con tope de seguridad del contrato en 500.00%"
                  >
                    <span className="rate-label">APY estimado</span>
                    <span className="rate-value rate-value--jade tabular">
                      {vaultState
                        ? formatApyPercent(vaultState.estimated_apy_bps)
                        : "0.00%"}
                    </span>
                    <span className="rate-sub tabular">
                      {vaultState
                        ? `${vaultState.accrue_count} distribución${vaultState.accrue_count === 1 ? "" : "es"}${vaultState.estimated_apy_bps >= 50_000 ? " · tope 500%" : ""}`
                        : "En cadena"}
                    </span>
                  </div>
                </div>
              </div>

              {!wallet.address && showInspector && (
                <form className="inspect-inline" onSubmit={handleInspectSubmit}>
                  <input
                    className="inspect-input mono"
                    value={inspectDraft}
                    onChange={(e) => setInspectDraft(e.target.value)}
                    placeholder="Dirección pública Stellar (G...)"
                    aria-label="Dirección Stellar a consultar"
                  />
                  <button type="submit" className="btn btn-secondary">
                    Ver posición
                  </button>
                </form>
              )}
            </div>

            <YieldCurveChart
              historyPoints={historyPoints}
              currentPriceScaled={
                vaultState?.price_per_share ?? BigInt(PRICE_SCALE)
              }
              projectedPriceScaled={accrueSimulation.nextPriceScaled}
              estimatedApyBps={vaultState?.estimated_apy_bps ?? 0}
              simYieldXlm={simYieldXlm}
              onChangeSimYield={setSimYieldXlm}
              depositedXlm={position?.total_deposited ?? 0n}
              userShares={position?.shares ?? 0n}
              currentUserValue={position?.current_value ?? 0n}
              projectedUserValue={accrueSimulation.nextUserValue}
              userDelta={accrueSimulation.userDelta}
              simSpotlighted={spotlightSection === "simulador"}
              onSimulatorInteract={() => setJudgeVerified(true)}
            />

            {/* Minimal Vault Composition Bar (Principal vs Accrued Yield + User Pool %) */}
            <div className="vault-composition tabular" aria-label="Composición de la bóveda">
              <div className="composition-meta">
                <div className="composition-legend">
                  <span className="comp-pill">
                    <span className="comp-dot comp-dot--base" />
                    <span>Capital {vaultComposition.principalPct.toFixed(1)}%</span>
                  </span>
                  <span className="comp-pill comp-pill--jade">
                    <span className="comp-dot comp-dot--yield" />
                    <span>Rendimiento {vaultComposition.yieldPct.toFixed(1)}%</span>
                  </span>
                </div>
                <span className="comp-share">
                  Tu cuota del vault:{" "}
                  <strong>{vaultComposition.userPoolSharePct.toFixed(1)}%</strong>
                </span>
              </div>
              <div className="composition-track" role="img" aria-label={`Capital ${vaultComposition.principalPct.toFixed(1)}%, rendimiento ${vaultComposition.yieldPct.toFixed(1)}%`}>
                <div
                  className="composition-seg composition-seg--principal"
                  style={{ width: `${vaultComposition.principalPct}%` }}
                />
                {vaultComposition.yieldPct > 0 && (
                  <div
                    className="composition-seg composition-seg--yield"
                    style={{ width: `${Math.max(vaultComposition.yieldPct, 1.5)}%` }}
                  />
                )}
              </div>
            </div>

            {/* Open 4-column summary strip (zero repeated cards) */}
            <div className="ledger-foot tabular">
              <div className="ledger-item">
                <span className="ledger-k">Capital depositado</span>
                <span className="ledger-v">
                  {position ? `${formatXlm(position.total_deposited)} XLM` : "0.00 XLM"}
                </span>
              </div>
              <div className="ledger-item">
                <span className="ledger-k">Capital retirado</span>
                <span className="ledger-v">
                  {position ? `${formatXlm(position.total_withdrawn)} XLM` : "0.00 XLM"}
                </span>
              </div>
              <div className="ledger-item">
                <span className="ledger-k">Activos en bóveda</span>
                <span className="ledger-v">
                  {vaultState ? `${formatXlm(vaultState.total_assets)} XLM` : "0.00 XLM"}
                </span>
                {solvency.verified && solvency.sacBalanceStroops !== null && (
                  <span
                    className="ledger-proof tabular"
                    title="Solvencia verificada en vivo contra balance() del contrato XLM SAC en Stellar Testnet"
                  >
                    <ShieldCheck size={12} />
                    <span>{solvency.ratioPct.toFixed(1)}% en XLM SAC</span>
                  </span>
                )}
              </div>
              <div className="ledger-item">
                <span className="ledger-k">Rendimiento acumulado</span>
                <span className="ledger-v ledger-v--jade">
                  {vaultState
                    ? `+${formatXlm(vaultState.total_yield_accrued)} XLM`
                    : "+0.00 XLM"}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT DOCKED ORDER RAIL */}
          <aside
            className={`order-plane ${spotlightSection === "operar" ? "section-spotlight" : ""}`}
            id="operar"
            aria-label="Operar en la bóveda"
          >
            <div>
              <div className="order-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={actionMode === "invest"}
                  className={`order-tab ${
                    actionMode === "invest" ? "order-tab--active" : ""
                  }`}
                  onClick={() => {
                    setActionMode("invest");
                    setAmountInput("100.00");
                  }}
                >
                  Invertir
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={actionMode === "withdraw"}
                  className={`order-tab ${
                    actionMode === "withdraw" ? "order-tab--active" : ""
                  }`}
                  onClick={() => {
                    setActionMode("withdraw");
                    if (position && position.shares > 0n) {
                      setAmountInput(stroopsToXlm(position.shares).toFixed(2));
                    } else {
                      setAmountInput("50.00");
                    }
                  }}
                >
                  Retirar
                </button>
              </div>

              <form onSubmit={handleActionSubmit}>
                <div className="amount-well">
                  <div className="amount-row">
                    <input
                      id="tx-amount"
                      type="number"
                      min="0.01"
                      step="any"
                      className="amount-input tabular"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder="100.00"
                      aria-label={
                        actionMode === "invest"
                          ? "Monto en XLM a invertir"
                          : "Cantidad de shares a retirar"
                      }
                    />
                    <span className="amount-unit">
                      {actionMode === "invest" ? "XLM" : "shares"}
                    </span>
                  </div>
                  <div className="amount-hint tabular">
                    {actionMode === "invest"
                      ? walletBalance
                        ? `Disponible: ${walletBalance.xlmBalance.toLocaleString("en-US", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })} XLM`
                        : "Conectá tu wallet en Testnet para firmar"
                      : `Disponibles: ${position ? formatXlm(position.shares, 4) : "0.0000"} shares`}
                  </div>
                </div>

                {!tradeValidation.valid && tradeValidation.reason && (
                  <div className="field-error" role="alert">
                    <AlertCircle size={13} />
                    <span>{tradeValidation.reason}</span>
                  </div>
                )}

                <div className="preset-strip">
                  {actionMode === "invest" ? (
                    <>
                      {INVEST_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`preset-btn tabular ${
                            parsedInputNumber === preset ? "preset-btn--active" : ""
                          }`}
                          onClick={() => setAmountInput(preset.toFixed(2))}
                        >
                          {preset} XLM
                        </button>
                      ))}
                      <button
                        type="button"
                        className="preset-btn"
                        onClick={handleMaxInvest}
                      >
                        Máx
                      </button>
                    </>
                  ) : (
                    [25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className="preset-btn tabular"
                        disabled={!position || position.shares <= 0n}
                        onClick={() => {
                          if (!position) return;
                          const portion = (position.shares * BigInt(pct)) / 100n;
                          setAmountInput(stroopsToXlm(portion).toFixed(4));
                        }}
                      >
                        {pct === 100 ? "Máx" : `${pct}%`}
                      </button>
                    ))
                  )}
                </div>

                <div className="order-summary">
                  <div className="summary-row">
                    <span className="summary-k">
                      {actionMode === "invest" ? "Recibís aprox." : "Recibís aprox."}
                    </span>
                    <span className="summary-v tabular">
                      {actionMode === "invest"
                        ? `${formatXlm(actionPreview, 4)} shares`
                        : `${formatXlm(actionPreview, 2)} XLM`}
                    </span>
                  </div>
                  <div className="summary-row">
                    <span className="summary-k">Precio actual</span>
                    <span className="summary-v tabular">
                      {vaultState
                        ? `${formatSharePrice(vaultState.price_per_share)} XLM por share`
                        : "1.0000 XLM por share"}
                    </span>
                  </div>
                  <div className="summary-row">
                    <span className="summary-k">Posición tras operar</span>
                    <span className="summary-v summary-v--delta tabular">
                      <span>{formatXlm(postTradePreview.currentPositionStroops)}</span>
                      <ArrowRight size={12} className="delta-arrow" />
                      <strong
                        className={
                          postTradePreview.deltaStroops > 0n
                            ? "delta-val--up"
                            : postTradePreview.deltaStroops < 0n
                              ? "delta-val--down"
                              : ""
                        }
                      >
                        {formatXlm(postTradePreview.nextPositionStroops)} XLM
                      </strong>
                    </span>
                  </div>
                  <div className="summary-row">
                    <span className="summary-k">Llamada en cadena</span>
                    <span className="summary-v summary-v--code mono">
                      {actionMode === "invest" ? "try_deposit()" : "try_withdraw()"}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-full"
                  disabled={
                    isSubmitting ||
                    (Boolean(wallet.address) && !tradeValidation.valid) ||
                    (actionMode === "invest" && Boolean(vaultState?.paused))
                  }
                >
                  {primaryActionLabel}
                </button>

                {txPhase && (
                  <div className="tx-stepper" role="status" aria-live="polite">
                    {(
                      [
                        { id: "simulating", label: "Simulando RPC" },
                        { id: "signing", label: "Firmando XDR" },
                        { id: "confirming", label: "Confirmando ledger" },
                      ] as const
                    ).map((step, idx) => {
                      const order = { simulating: 0, signing: 1, confirming: 2 };
                      const currentIdx = order[txPhase];
                      const state =
                        idx < currentIdx
                          ? "done"
                          : idx === currentIdx
                            ? "active"
                            : "pending";
                      return (
                        <span
                          key={step.id}
                          className={`tx-step tx-step--${state}`}
                        >
                          <span className="tx-step-dot">
                            {state === "done" ? <Check size={9} /> : idx + 1}
                          </span>
                          <span>{step.label}</span>
                        </span>
                      );
                    })}
                  </div>
                )}

                {!wallet.address && (
                  <button
                    type="button"
                    className="ephemeral-fallback"
                    onClick={() => void wallet.connectEphemeral()}
                    disabled={wallet.isCreatingEphemeral || wallet.isConnecting}
                  >
                    <Zap size={12} />
                    <span>
                      {wallet.isCreatingEphemeral
                        ? "Creando y fondeando cuenta en Testnet..."
                        : "O probá en 1 clic con cuenta efímera Testnet (Friendbot)"}
                    </span>
                  </button>
                )}
              </form>
            </div>

            {/* Admin Controls */}
            <div className="admin-zone">
              <div className="admin-head">
                <h2 className="admin-title">Distribuir rendimiento</h2>
                <span
                  className={`admin-meta ${isAdminWallet ? "admin-meta--ok" : ""}`}
                >
                  {isAdminWallet
                    ? "Admin autorizado"
                    : `Solo admin ${shortenAddress(
                        vaultState?.admin ?? DEMO_ADMIN_ADDRESS,
                        4,
                        4
                      )}`}
                </span>
              </div>

              <div className="admin-controls">
                <div className="admin-well">
                  <input
                    type="number"
                    min="0.1"
                    step="any"
                    className="admin-input tabular"
                    value={adminYieldInput}
                    onChange={(e) => setAdminYieldInput(e.target.value)}
                    aria-label="Rendimiento XLM a distribuir con accrue"
                    disabled={!isAdminWallet || isSubmitting}
                  />
                  <span className="admin-unit">XLM</span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleAdminAccrue()}
                  disabled={!isAdminWallet || isSubmitting}
                >
                  Ejecutar accrue
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleTogglePause()}
                  disabled={!isAdminWallet || isSubmitting}
                >
                  {vaultState?.paused ? <Play size={13} /> : <Pause size={13} />}
                  <span>{vaultState?.paused ? "Reanudar" : "Pausar"}</span>
                </button>
              </div>

              <div className="cli-strip">
                <span>¿Disparando desde terminal?</span>
                <button
                  type="button"
                  className="cli-btn"
                  onClick={() => void handleCopy("cli", cliAccrueCommand)}
                >
                  {copiedId === "cli" ? <Check size={12} /> : <Copy size={12} />}
                  <span>
                    {copiedId === "cli" ? "Comando copiado" : "Copiar accrue CLI"}
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </section>

        {/* Cross-Contract Call Tracer & Live RPC try_* Verification Strip */}
        <section
          className="trace-band"
          aria-label="Flujo cross-contract y prueba en vivo de errores try_"
        >
          <div className="trace-top">
            <div className="trace-flow">
              {(
                [
                  { n: 1, label: "Cuenta", mono: false },
                  { n: 2, label: "BovedaInvestor", mono: true },
                  { n: 3, label: "authorize_as_current_contract + try_*", mono: true },
                  { n: 4, label: "BovedaVault + XLM SAC", mono: true },
                ] as const
              ).map((node, idx) => {
                const isReached = tracePulse.step >= node.n;
                const isCaught =
                  tracePulse.mode === "caught" && tracePulse.caughtNode === node.n;
                const isDefaultActive =
                  tracePulse.mode === "idle" && (node.n === 2 || node.n === 3);
                const wireLit = tracePulse.step > node.n;
                return (
                  <div key={node.n} className="trace-node-group">
                    <span
                      className={`trace-step ${
                        isCaught
                          ? "trace-step--caught"
                          : isReached
                            ? "trace-step--lit"
                            : isDefaultActive
                              ? "trace-step--active"
                              : ""
                      }`}
                    >
                      <span className="trace-n">{node.n}</span>
                      <span className={node.mono ? "mono" : ""}>{node.label}</span>
                    </span>
                    {idx < 3 && (
                      <span
                        className={`trace-wire ${wireLit ? "trace-wire--lit" : ""}`}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="trace-actions" role="group" aria-label="Simular errores en Soroban RPC sin gas">
              <span className="trace-actions-label">Probar captura en RPC:</span>
              <button
                type="button"
                className="mini-btn"
                disabled={trySimLoading !== null}
                onClick={() => void handleRunTrySimulation("invalid_amount")}
              >
                {trySimLoading === "invalid_amount" ? "Simulando..." : "Monto 0"}
              </button>
              <button
                type="button"
                className="mini-btn"
                disabled={trySimLoading !== null}
                onClick={() => void handleRunTrySimulation("insufficient_shares")}
              >
                {trySimLoading === "insufficient_shares" ? "Simulando..." : "Retiro excedido"}
              </button>
              <button
                type="button"
                className="mini-btn"
                disabled={trySimLoading !== null}
                onClick={() => void handleRunTrySimulation("non_admin_accrue")}
              >
                {trySimLoading === "non_admin_accrue" ? "Simulando..." : "accrue sin admin"}
              </button>
            </div>
          </div>

          {trySimResult && (
            <div className="trace-result" role="status">
              <div className="trace-result-head">
                <ShieldCheck size={14} className="trace-ok-icon" />
                <span className="mono">{trySimResult.method}</span>
                <span className="trace-code mono">{trySimResult.expectedCode}</span>
                <span className="trace-latency tabular">{trySimResult.latencyMs} ms RPC</span>
              </div>
              <div className="trace-result-msg">{trySimResult.friendlyMessage}</div>
            </div>
          )}

          {rpcTelemetry && (
            <div className="rpc-telemetry-bar tabular" aria-label="Telemetría real de Soroban RPC">
              <span className="rpc-tel-label">
                <Terminal size={12} />
                <span>Soroban RPC</span>
              </span>
              <span className="rpc-tel-chip mono">{rpcTelemetry.method}</span>
              {rpcTelemetry.latestLedger && (
                <span className="rpc-tel-chip">Ledger #{rpcTelemetry.latestLedger}</span>
              )}
              {rpcTelemetry.minResourceFeeStroops !== null && (
                <span className="rpc-tel-chip">
                  Fee {formatResourceFeeXlm(rpcTelemetry.minResourceFeeStroops)}
                </span>
              )}
              {rpcTelemetry.cpuInstructions !== null && (
                <span className="rpc-tel-chip">
                  {formatCpuInstructions(rpcTelemetry.cpuInstructions)}
                </span>
              )}
              <span className="rpc-tel-chip">
                Footprint {rpcTelemetry.readOnlyKeys}R/{rpcTelemetry.readWriteKeys}W
              </span>
              {rpcTelemetry.authEntryCount > 0 && (
                <span className="rpc-tel-chip">Auth {rpcTelemetry.authEntryCount}</span>
              )}
              <span className="rpc-tel-chip rpc-tel-chip--muted">{rpcTelemetry.latencyMs} ms</span>
            </div>
          )}
        </section>

        {/* Open Two-Column Verification Band */}
        <section className="audit-split" aria-label="Contratos y actividad en cadena">
          <div
            className={`audit-col ${spotlightSection === "contratos" ? "section-spotlight" : ""}`}
            id="contratos"
          >
            <div className="audit-heading-row">
              <h2 className="audit-heading">Contratos desplegados en Testnet</h2>
              <div className="audit-heading-tools">
                <button
                  type="button"
                  className={`mini-btn ${showRpcPayload ? "mini-btn--active" : ""}`}
                  onClick={() => setShowRpcPayload((v) => !v)}
                  aria-expanded={showRpcPayload}
                  title="Inspeccionar respuesta JSON en vivo de get_vault_state() y get_position()"
                >
                  <Terminal size={11} />
                  <span>{showRpcPayload ? "Ocultar RPC" : "Ver RPC"}</span>
                </button>
                <a
                  href="https://github.com/frarojas/boveda-cr-soroban/actions"
                  target="_blank"
                  rel="noreferrer"
                  className="ci-pill tabular"
                  title="Ver pruebas automatizadas y compilación Wasm en GitHub Actions"
                >
                  <ShieldCheck size={11} />
                  <span>170 tests · CI</span>
                  <ExternalLink size={10} />
                </a>
              </div>
            </div>

            {showRpcPayload && (
              <div className="rpc-inspector" role="region" aria-label="Inspección RPC en vivo">
                <div className="rpc-inspector-head">
                  <span className="mono">get_vault_state() + get_position({shortenAddress(activeAddress, 4, 4)})</span>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void handleCopy("rpc-json", rawRpcJson)}
                  >
                    {copiedId === "rpc-json" ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedId === "rpc-json" ? "Copiado" : "Copiar JSON"}</span>
                  </button>
                </div>
                <pre className="rpc-inspector-pre mono">{rawRpcJson}</pre>
              </div>
            )}
            <ul className="contract-list">
              <li className="contract-row">
                <div>
                  <div className="contract-name">Bóveda de rendimiento</div>
                  <div className="contract-id mono">{VAULT_CONTRACT_ID}</div>
                </div>
                <div className="contract-links">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void handleCopy("vault", VAULT_CONTRACT_ID)}
                  >
                    {copiedId === "vault" ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedId === "vault" ? "Copiado" : "ID"}</span>
                  </button>
                  <a
                    href={VAULT_EXPERT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mini-btn"
                  >
                    <span>Expert</span>
                    <ExternalLink size={11} />
                  </a>
                  <a
                    href={VAULT_LAB_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mini-btn"
                  >
                    <span>Lab</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </li>

              <li className="contract-row">
                <div>
                  <div className="contract-name">
                    Contrato inversor ({investorCount}{" "}
                    {investorCount === 1 ? "cuenta" : "cuentas"})
                  </div>
                  <div className="contract-id mono">{INVESTOR_CONTRACT_ID}</div>
                </div>
                <div className="contract-links">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void handleCopy("investor", INVESTOR_CONTRACT_ID)}
                  >
                    {copiedId === "investor" ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedId === "investor" ? "Copiado" : "ID"}</span>
                  </button>
                  <a
                    href={INVESTOR_EXPERT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mini-btn"
                  >
                    <span>Expert</span>
                    <ExternalLink size={11} />
                  </a>
                  <a
                    href={INVESTOR_LAB_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="mini-btn"
                  >
                    <span>Lab</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </li>

              <li className="contract-row">
                <div>
                  <div className="contract-name">Token nativo XLM</div>
                  <div className="contract-id mono">{NATIVE_XLM_SAC_ID}</div>
                </div>
                <div className="contract-links">
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => void handleCopy("xlm", NATIVE_XLM_SAC_ID)}
                  >
                    {copiedId === "xlm" ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedId === "xlm" ? "Copiado" : "ID"}</span>
                  </button>
                </div>
              </li>
            </ul>
          </div>

          <div
            className={`audit-col ${spotlightSection === "actividad" ? "section-spotlight" : ""}`}
            id="actividad"
          >
            <div className="audit-heading-row">
              <h2 className="audit-heading">Actividad reciente en cadena</h2>
              <div className="activity-head-tools">
                <div className="activity-filters" role="group" aria-label="Filtrar actividad">
                  {(
                    [
                      { id: "all", label: "Todos" },
                      { id: "yield", label: "Rendimientos" },
                      { id: "trades", label: "Operaciones" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`filter-pill ${
                        activityFilter === tab.id ? "filter-pill--active" : ""
                      }`}
                      onClick={() => setActivityFilter(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={handleExportAuditJson}
                  title="Descargar reporte JSON auditable de posición, solvencia SAC y eventos"
                >
                  <Download size={11} />
                  <span>JSON</span>
                </button>
              </div>
            </div>
            {filteredEvents.length === 0 ? (
              <div className="empty-note">
                {isLoading
                  ? "Consultando actividad reciente en Stellar Testnet..."
                  : events.length === 0
                    ? "Todavía no hay movimientos recientes en esta ventana de bloques."
                    : "No hay eventos en esta categoría todavía."}
              </div>
            ) : (
              <ul className="event-list">
                {filteredEvents.map((ev) => (
                  <li key={ev.id} className="event-row">
                    <div className="event-main">
                      <span
                        className={`event-badge event-badge--${ev.kind}`}
                        aria-hidden="true"
                      >
                        {ev.kind === "accrue" ? (
                          <TrendingUp size={12} />
                        ) : ev.kind === "invest" ? (
                          <ArrowDownLeft size={12} />
                        ) : ev.kind === "withdraw" ? (
                          <ArrowUpRight size={12} />
                        ) : (
                          <Pause size={11} />
                        )}
                      </span>
                      <div>
                        <div className="event-headline tabular">{ev.headline}</div>
                        <div className="event-detail tabular">{ev.detail}</div>
                      </div>
                    </div>
                    <div className="event-meta mono tabular">
                      <div>#{ev.ledger}</div>
                      {ev.txHash && (
                        <a
                          href={`https://stellar.expert/explorer/testnet/tx/${ev.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="event-tx-link"
                        >
                          <span>Ver tx</span>
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>

      <footer className="desk-footer">
        <div className="desk-footer-inner">
          <span>Bóveda Pura Vida · Vault DeFi + Contrato Inversor en Stellar Soroban Testnet</span>
          <div className="desk-footer-links">
            <button
              type="button"
              className="footer-link-btn"
              onClick={() => setShowDemoVideo(true)}
            >
              <Play size={11} />
              <span>Video demo (47s)</span>
            </button>
            <a
              href="https://github.com/frarojas/boveda-cr-soroban"
              target="_blank"
              rel="noreferrer"
            >
              GitHub
            </a>
            <a href={VAULT_EXPERT_URL} target="_blank" rel="noreferrer">
              Vault Expert
            </a>
            <a href={INVESTOR_EXPERT_URL} target="_blank" rel="noreferrer">
              Investor Expert
            </a>
          </div>
        </div>
      </footer>

      <dialog
        ref={demoDialogRef}
        className="demo-dialog"
        aria-labelledby="demo-dialog-title"
        onClose={() => setShowDemoVideo(false)}
        onClick={handleDemoDialogClick}
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="demo-dialog-inner">
          <div className="demo-dialog-head">
            <div className="demo-dialog-title-wrap">
              <span className="demo-dialog-badge">Testnet Live · 47s</span>
              <h2 id="demo-dialog-title" className="demo-dialog-title">
                Demo en vivo · invest → accrue → try_*
              </h2>
            </div>
            <div className="demo-dialog-actions">
              <a
                href={DEMO_VIDEO_URL}
                target="_blank"
                rel="noreferrer"
                className="mini-btn"
              >
                <span>YouTube</span>
                <ExternalLink size={11} />
              </a>
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => setShowDemoVideo(false)}
                aria-label="Cerrar video demo"
                title="Cerrar (Esc)"
              >
                <X size={15} />
              </button>
            </div>
          </div>
          <div className="demo-video-frame">
            {showDemoVideo && (
              <iframe
                src={DEMO_VIDEO_EMBED_URL}
                title="Bóveda Pura Vida — Demo en vivo en Stellar Soroban Testnet"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            )}
          </div>
        </div>
      </dialog>

      {/* Compact Sticky Mobile Quick-Action Dock (< 640px) */}
      <div className="mobile-dock" role="region" aria-label="Acciones rápidas en móvil">
        <div className="mobile-dock-meta tabular">
          <span className="mobile-dock-val">
            {position ? formatXlm(position.current_value) : "0.00"} XLM
          </span>
          <span className="mobile-dock-sub">
            {vaultState
              ? `${formatSharePrice(vaultState.price_per_share)}/sh · ${formatApyPercent(vaultState.estimated_apy_bps)}`
              : "1.0000/sh"}
          </span>
        </div>
        <div className="mobile-dock-actions">
          {!wallet.address ? (
            <>
              <button
                type="button"
                className="btn btn-secondary mobile-dock-btn"
                onClick={() => void wallet.connectEphemeral()}
                disabled={wallet.isCreatingEphemeral || wallet.isConnecting}
              >
                <Zap size={12} />
                <span>{wallet.isCreatingEphemeral ? "..." : "Probar"}</span>
              </button>
              <button
                type="button"
                className="btn btn-primary mobile-dock-btn"
                onClick={() => handleJumpToOrder("invest")}
              >
                Invertir
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary mobile-dock-btn"
                onClick={() => handleJumpToOrder("withdraw")}
              >
                Retirar
              </button>
              <button
                type="button"
                className="btn btn-primary mobile-dock-btn"
                onClick={() => handleJumpToOrder("invest")}
              >
                Invertir
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
