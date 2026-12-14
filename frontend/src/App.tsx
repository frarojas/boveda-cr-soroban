import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { YieldCurveChart } from "./components/YieldCurveChart";
import { useStellarWallet } from "./hooks/useStellarWallet";
import {
  DEMO_ADMIN_ADDRESS,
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
  checkAccountFunded,
  fetchPositionReport,
  fetchRecentVaultEvents,
  fetchVaultOverview,
  formatApyPercent,
  formatSharePrice,
  formatXlm,
  fundTestnetAccount,
  investTx,
  previewDepositShares,
  previewWithdrawAssets,
  setVaultPausedTx,
  shortenAddress,
  simulateAccrueImpact,
  stroopsToXlm,
  withdrawTx,
  xlmToStroops,
  type RawPositionReport,
  type RawVaultState,
  type VaultActivityEvent,
} from "./lib/bovedaContract";

type ActionMode = "invest" | "withdraw";

interface NoticeState {
  kind: "ok" | "warn" | "err";
  text: string;
  txHash?: string;
}

const SIM_YIELD_PRESETS = [1, 5, 10, 25];
const INVEST_PRESETS = [10, 50, 100];

export default function App() {
  const wallet = useStellarWallet();

  const [vaultState, setVaultState] = useState<RawVaultState | null>(
    INITIAL_TESTNET_VAULT_STATE
  );
  const [investorCount, setInvestorCount] = useState<number>(1);
  const [position, setPosition] = useState<RawPositionReport | null>(
    INITIAL_TESTNET_POSITION
  );
  const [events, setEvents] = useState<VaultActivityEvent[]>(
    INITIAL_TESTNET_EVENTS
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const [inspectAddress, setInspectAddress] = useState<string>(DEMO_ADMIN_ADDRESS);
  const [inspectDraft, setInspectDraft] = useState<string>(DEMO_ADMIN_ADDRESS);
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
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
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
      const [overview, pos, recentEvents] = await Promise.all([
        fetchVaultOverview(),
        fetchPositionReport(targetAddr),
        fetchRecentVaultEvents(10),
      ]);
      setVaultState(overview.vault);
      setInvestorCount(overview.investorCount);
      setPosition(pos);
      if (recentEvents.length > 0) {
        setEvents(recentEvents);
      }
      setLastUpdatedAt(new Date());
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "No se pudo consultar el estado en Stellar Testnet.";
      setNotice({ kind: "err", text: msg });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll(activeAddress);
  }, [activeAddress, refreshAll]);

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

  const parsedInputStroops = useMemo(() => {
    const num = Number.parseFloat(amountInput);
    if (!Number.isFinite(num) || num <= 0) return 0n;
    try {
      return xlmToStroops(num);
    } catch {
      return 0n;
    }
  }, [amountInput]);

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

  const depositedPrincipalInVault = useMemo(() => {
    if (!vaultState) return 0n;
    const diff = vaultState.total_assets - vaultState.total_yield_accrued;
    return diff > 0n ? diff : 0n;
  }, [vaultState]);

  const latestEvent = events[0] ?? null;

  const syncLabel = useMemo(() => {
    if (isLoading && !lastUpdatedAt) return "Sincronizando Testnet...";
    if (!lastUpdatedAt) return "Stellar Testnet";
    return `Actualizado ${lastUpdatedAt.toLocaleTimeString("es-CR", {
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
        text: "Cuenta fondeada en Testnet con Friendbot (10,000 XLM de prueba).",
      });
    } catch (err) {
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Error con Friendbot.",
      });
    } finally {
      setIsFunding(false);
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wallet.address) {
      await wallet.connect();
      return;
    }
    if (parsedInputStroops <= 0n) {
      setNotice({ kind: "err", text: "Ingresá un monto mayor a 0." });
      return;
    }

    setIsSubmitting(true);
    setNotice(null);
    try {
      if (actionMode === "invest") {
        const { sharesReceived, txHash } = await investTx(
          wallet.address,
          parsedInputStroops,
          wallet.signTransaction
        );
        setNotice({
          kind: "ok",
          text: `Inversión confirmada: recibiste ${formatXlm(sharesReceived)} shares vía Contrato Inversor.`,
          txHash,
        });
      } else {
        const { assetsReceived, txHash } = await withdrawTx(
          wallet.address,
          parsedInputStroops,
          wallet.signTransaction
        );
        setNotice({
          kind: "ok",
          text: `Retiro confirmado: recibiste ${formatXlm(assetsReceived)} XLM en tu cuenta.`,
          txHash,
        });
      }

      await Promise.all([
        refreshAll(wallet.address),
        checkAccountFunded(wallet.address).then(setWalletBalance),
      ]);
    } catch (err) {
      setNotice({
        kind: "err",
        text:
          err instanceof Error
            ? err.message
            : "Error al enviar la transacción.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdminAccrue = async () => {
    if (!wallet.address) return;
    const yieldNum = Number.parseFloat(adminYieldInput);
    if (!Number.isFinite(yieldNum) || yieldNum <= 0) {
      setNotice({ kind: "err", text: "Ingresá un rendimiento en XLM mayor a 0." });
      return;
    }
    setIsSubmitting(true);
    setNotice(null);
    try {
      const yieldStroops = xlmToStroops(yieldNum);
      const { newPriceScaled, txHash } = await accrueYieldTx(
        wallet.address,
        yieldStroops,
        wallet.signTransaction
      );
      setNotice({
        kind: "ok",
        text: `accrue(+${yieldNum.toFixed(2)} XLM) ejecutado. Nuevo precio por share: ${formatSharePrice(newPriceScaled)} XLM.`,
        txHash,
      });
      await Promise.all([
        refreshAll(activeAddress),
        checkAccountFunded(wallet.address).then(setWalletBalance),
      ]);
    } catch (err) {
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Error al ejecutar accrue().",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTogglePause = async () => {
    if (!wallet.address || !vaultState) return;
    setIsSubmitting(true);
    setNotice(null);
    try {
      const nextPaused = !vaultState.paused;
      const { txHash } = await setVaultPausedTx(
        wallet.address,
        nextPaused,
        wallet.signTransaction
      );
      setNotice({
        kind: nextPaused ? "warn" : "ok",
        text: nextPaused
          ? "Bóveda pausada. Los intentos de invest() ahora devolverán VaultDepositFailed vía try_deposit."
          : "Bóveda reanudada y lista para recibir depósitos.",
        txHash,
      });
      await refreshAll(activeAddress);
    } catch (err) {
      setNotice({
        kind: "err",
        text: err instanceof Error ? err.message : "Error al actualizar pausa.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInspectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inspectDraft.trim();
    if (/^G[A-Z2-7]{55}$/.test(cleaned)) {
      setInspectAddress(cleaned);
      setShowInspector(false);
      setNotice(null);
    } else {
      setNotice({
        kind: "err",
        text: "Ingresá una dirección pública Stellar válida (empieza con G y tiene 56 caracteres).",
      });
    }
  };

  const handleMaxInvest = () => {
    if (walletBalance && walletBalance.xlmBalance > 2) {
      // Keep 2 XLM reserve for Soroban fees
      const safeMax = Math.max(0.1, walletBalance.xlmBalance - 2);
      setAmountInput(safeMax.toFixed(2));
    } else {
      setAmountInput("250.00");
    }
  };

  const cliAccrueCommand = `stellar contract invoke --id ${VAULT_CONTRACT_ID} --source vaca-deployer --network testnet -- accrue --yield_amount 50000000`;

  return (
    <div className="vault-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2.75L20 7.35V16.65L12 21.25L4 16.65V7.35L12 2.75Z"
                  stroke="#f5f7fa"
                  strokeWidth="1.65"
                  strokeLinejoin="round"
                />
                <path
                  d="M12 7.5L15.9 9.75V14.25L12 16.5L8.1 14.25V9.75L12 7.5Z"
                  stroke="#22c55e"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="1.4" fill="#f5f7fa" />
              </svg>
            </div>
            <h1 className="brand-title">Bóveda Pura Vida</h1>
            <div className="brand-badges">
              <span className="meta-pill">
                <span
                  className={`status-dot ${vaultState?.paused ? "status-dot--paused" : ""}`}
                />
                <span>{vaultState?.paused ? "Pausada" : "Testnet"}</span>
              </span>
              <span className="meta-pill mono">Soroban v25</span>
            </div>
          </div>

          <nav className="topbar-nav" aria-label="Secciones">
            <a href="#panel" className="nav-link">
              Panel
            </a>
            <a href="#simulador" className="nav-link">
              Simulador
            </a>
            <a href="#contratos" className="nav-link">
              Contratos
            </a>
            <a href="#eventos" className="nav-link">
              Eventos
            </a>
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-icon"
              onClick={() => void refreshAll(activeAddress)}
              disabled={isLoading}
              aria-label="Actualizar datos on-chain"
              title="Actualizar datos desde Testnet"
            >
              <RefreshCw size={15} />
            </button>

            {wallet.address ? (
              <>
                <div className="wallet-pill">
                  <Wallet size={14} />
                  <span className="mono">{shortenAddress(wallet.address, 4, 4)}</span>
                  {walletBalance && (
                    <>
                      <span className="wallet-sep">·</span>
                      <span className="wallet-balance tabular">
                        {walletBalance.xlmBalance.toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        XLM
                      </span>
                    </>
                  )}
                </div>

                {walletBalance &&
                  (!walletBalance.funded || walletBalance.xlmBalance < 20) && (
                    <button
                      type="button"
                      className="btn btn-amber"
                      onClick={() => void handleFundFriendbot()}
                      disabled={isFunding}
                    >
                      <Coins size={14} />
                      <span>{isFunding ? "Fondeando..." : "Friendbot"}</span>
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
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void wallet.connect()}
                disabled={wallet.isConnecting}
              >
                <Wallet size={14} />
                <span>
                  {wallet.isConnecting ? "Conectando..." : "Conectar Wallet"}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="vault-main" id="panel">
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
                  Ver tx ({notice.txHash.slice(0, 8)}…)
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

        {/* 4-Column Unified Metric Strip */}
        <section className="kpi-strip" aria-label="Indicadores de la bóveda">
          <div className="kpi-cell">
            <span className="kpi-label">Precio por Share</span>
            <span className="kpi-value tabular">
              {vaultState
                ? `${formatSharePrice(vaultState.price_per_share)} XLM`
                : "—"}
            </span>
            <span className="kpi-sub tabular">
              {vaultState
                ? `${sharePriceDeltaPct >= 0 ? "+" : ""}${sharePriceDeltaPct.toFixed(2)}% sobre 1.0000`
                : "Cargando Testnet..."}
            </span>
          </div>

          <div className="kpi-cell">
            <span className="kpi-label">APY Estimado</span>
            <span className="kpi-value tabular">
              {vaultState
                ? formatApyPercent(vaultState.estimated_apy_bps)
                : "—"}
            </span>
            <span className="kpi-sub tabular">
              {vaultState
                ? `${vaultState.accrue_count} evento${vaultState.accrue_count === 1 ? "" : "s"} accrue()`
                : "Cálculo on-chain"}
            </span>
          </div>

          <div className="kpi-cell">
            <span className="kpi-label">TVL en Bóveda</span>
            <span className="kpi-value tabular">
              {vaultState ? `${formatXlm(vaultState.total_assets)} XLM` : "—"}
            </span>
            <span className="kpi-sub tabular">
              {vaultState
                ? `${formatXlm(depositedPrincipalInVault)} depositado + ${formatXlm(vaultState.total_yield_accrued)} yield`
                : "Native XLM SAC"}
            </span>
          </div>

          <div className="kpi-cell">
            <span className="kpi-label">Rendimiento Acumulado</span>
            <span className="kpi-value kpi-value--emerald tabular">
              {vaultState
                ? `+${formatXlm(vaultState.total_yield_accrued)} XLM`
                : "—"}
            </span>
            <span className="kpi-sub kpi-sub--emerald tabular">
              {vaultState
                ? `${sharePriceDeltaPct >= 0 ? "+" : ""}${sharePriceDeltaPct.toFixed(2)}% · ${investorCount} inversor${investorCount === 1 ? "" : "es"}`
                : "100% solvente"}
            </span>
          </div>
        </section>

        {/* Main 60 / 40 Workspace */}
        <section className="workspace-grid">
          {/* LEFT: Position + Interactive Yield Curve + Simulator */}
          <div className="panel" id="simulador">
            <div className="panel-head">
              <div className="panel-title-group">
                <h2 className="panel-title">Posición del Inversor</h2>
                <span className="code-chip">get_position()</span>
              </div>
              <div className="panel-meta tabular">
                {!wallet.address && (
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => setShowInspector((v) => !v)}
                  >
                    {showInspector
                      ? "Ocultar cuenta"
                      : `Demo ${shortenAddress(activeAddress, 4, 4)}`}
                  </button>
                )}
                <span>{syncLabel}</span>
              </div>
            </div>

            {!wallet.address && showInspector && (
              <form className="inspect-bar" onSubmit={handleInspectSubmit}>
                <input
                  className="inspect-input mono"
                  value={inspectDraft}
                  onChange={(e) => setInspectDraft(e.target.value)}
                  placeholder="Dirección pública Stellar (G...)"
                  aria-label="Dirección Stellar a consultar"
                />
                <button type="submit" className="btn btn-secondary">
                  Consultar
                </button>
              </form>
            )}

            <div className="panel-body">
              <div className="position-hero">
                <div className="position-amount tabular">
                  {position ? `${formatXlm(position.current_value)} XLM` : "0.00 XLM"}
                </div>
                <span
                  className={`profit-pill tabular ${
                    !position || position.profit <= 0n ? "profit-pill--neutral" : ""
                  }`}
                >
                  {position && position.profit >= 0n ? "+" : ""}
                  {position ? formatXlm(position.profit) : "0.00"} XLM (
                  {profitPct >= 0 ? "+" : ""}
                  {profitPct.toFixed(2)}%)
                </span>
              </div>
              <div className="position-shares-sub tabular">
                {position ? formatXlm(position.shares, 4) : "0.0000"} Shares
              </div>

              <YieldCurveChart
                currentPriceScaled={
                  vaultState?.price_per_share ?? BigInt(PRICE_SCALE)
                }
                projectedPriceScaled={accrueSimulation.nextPriceScaled}
                simYieldXlm={simYieldXlm}
                depositedXlm={position?.total_deposited ?? 0n}
                currentUserValue={position?.current_value ?? 0n}
                projectedUserValue={accrueSimulation.nextUserValue}
                userDelta={accrueSimulation.userDelta}
              />

              <div className="sim-strip">
                <span className="sim-label">Simular rendimiento:</span>
                <div
                  className="sim-chips"
                  role="group"
                  aria-label="Monto de accrue a simular"
                >
                  {SIM_YIELD_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`sim-chip tabular ${
                        simYieldXlm === preset ? "sim-chip--active" : ""
                      }`}
                      onClick={() => setSimYieldXlm(preset)}
                    >
                      +{preset} XLM
                    </button>
                  ))}
                </div>
              </div>

              <ul className="breakdown-list">
                <li className="breakdown-row">
                  <span className="breakdown-key">Shares en posesión</span>
                  <span className="breakdown-val tabular">
                    {position ? formatXlm(position.shares, 4) : "0.0000"}
                  </span>
                </li>
                <li className="breakdown-row">
                  <span className="breakdown-key">Capital depositado</span>
                  <span className="breakdown-val tabular">
                    {position ? `${formatXlm(position.total_deposited)} XLM` : "0.00 XLM"}
                  </span>
                </li>
                <li className="breakdown-row">
                  <span className="breakdown-key">Capital retirado</span>
                  <span className="breakdown-val tabular">
                    {position ? `${formatXlm(position.total_withdrawn)} XLM` : "0.00 XLM"}
                  </span>
                </li>
                <li className="breakdown-row">
                  <span className="breakdown-key">Interés devengado (accrued)</span>
                  <span
                    className={`breakdown-val tabular ${
                      position && position.profit > 0n
                        ? "breakdown-val--emerald"
                        : ""
                    }`}
                  >
                    {position && position.profit >= 0n ? "+" : ""}
                    {position ? `${formatXlm(position.profit)} XLM` : "0.00 XLM"}
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* RIGHT: Trade Panel + Admin Controls */}
          <div className="panel">
            <div className="panel-body panel-body--trade">
              <div>
                <div className="trade-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={actionMode === "invest"}
                    className={`trade-tab ${
                      actionMode === "invest" ? "trade-tab--active" : ""
                    }`}
                    onClick={() => {
                      setActionMode("invest");
                      setAmountInput("100.00");
                    }}
                  >
                    Invertir XLM
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={actionMode === "withdraw"}
                    className={`trade-tab ${
                      actionMode === "withdraw" ? "trade-tab--active" : ""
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
                    Retirar Shares
                  </button>
                </div>

                <form onSubmit={handleActionSubmit}>
                  <div className="input-box">
                    <div className="input-top-row">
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
                            : "Shares a retirar"
                        }
                      />
                      <span className="amount-unit">
                        {actionMode === "invest" ? "XLM" : "SHARES"}
                      </span>
                    </div>
                    <div className="input-balance tabular">
                      {actionMode === "invest"
                        ? walletBalance
                          ? `Disponible: ${walletBalance.xlmBalance.toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })} XLM`
                          : "Conectá tu wallet en Stellar Testnet"
                        : `Shares disponibles: ${position ? formatXlm(position.shares, 4) : "0.0000"}`}
                    </div>
                  </div>

                  <div className="preset-row">
                    {actionMode === "invest" ? (
                      <>
                        {INVEST_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            className={`preset-btn tabular ${
                              Number.parseFloat(amountInput) === preset
                                ? "preset-btn--active"
                                : ""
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
                            const portion =
                              (position.shares * BigInt(pct)) / 100n;
                            setAmountInput(stroopsToXlm(portion).toFixed(4));
                          }}
                        >
                          {pct === 100 ? "Máx" : `${pct}%`}
                        </button>
                      ))
                    )}
                  </div>

                  <div className="summary-box">
                    <div className="summary-row">
                      <span className="summary-key">
                        {actionMode === "invest"
                          ? "Shares estimadas"
                          : "XLM estimados"}
                      </span>
                      <span className="summary-val tabular">
                        {actionMode === "invest"
                          ? `${formatXlm(actionPreview, 4)} SHARES`
                          : `${formatXlm(actionPreview, 2)} XLM`}
                      </span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Tipo de cambio</span>
                      <span className="summary-val tabular">
                        {vaultState
                          ? `${formatSharePrice(vaultState.price_per_share)} XLM/SHARE`
                          : "1.0000 XLM/SHARE"}
                      </span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Función Soroban</span>
                      <span className="summary-val summary-val--code mono">
                        {actionMode === "invest"
                          ? "try_deposit()"
                          : "try_withdraw()"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-full"
                    disabled={
                      isSubmitting ||
                      (actionMode === "invest" && Boolean(vaultState?.paused))
                    }
                  >
                    {!wallet.address
                      ? "Conectar Wallet para operar"
                      : isSubmitting
                        ? "Confirmando en Testnet..."
                        : actionMode === "invest"
                          ? vaultState?.paused
                            ? "Bóveda pausada"
                            : "Invertir en la Bóveda"
                          : "Retirar a mi Wallet"}
                  </button>
                </form>
              </div>

              {/* Compact Admin & CLI Controls */}
              <div className="admin-block">
                <div className="admin-top">
                  <span className="admin-label">
                    Controles de Simulación / Admin (Testnet)
                  </span>
                  <span
                    className={`admin-role ${isAdminWallet ? "admin-role--ok" : ""}`}
                  >
                    {isAdminWallet
                      ? "Admin conectado"
                      : `Solo admin (${shortenAddress(
                          vaultState?.admin ?? DEMO_ADMIN_ADDRESS,
                          4,
                          4
                        )})`}
                  </span>
                </div>

                <div className="admin-row">
                  <div className="admin-input-wrap">
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      className="admin-input tabular"
                      value={adminYieldInput}
                      onChange={(e) => setAdminYieldInput(e.target.value)}
                      aria-label="Rendimiento XLM para accrue"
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
                    Ejecutar accrue()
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

                <div className="cli-row">
                  <span>¿Probando desde terminal con Stellar CLI?</span>
                  <button
                    type="button"
                    className="cli-copy-btn"
                    onClick={() => void handleCopy("cli", cliAccrueCommand)}
                  >
                    {copiedId === "cli" ? <Check size={12} /> : <Copy size={12} />}
                    <span>
                      {copiedId === "cli"
                        ? "Comando copiado"
                        : "Copiar accrue(5) CLI"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Compact Transparency Status Strip (First-Viewport Anchor) */}
        <section className="status-strip" aria-label="Resumen de contratos y actividad">
          <div className="status-strip-left">
            <span>Registro de Contratos (Soroban):</span>
            <button
              type="button"
              className="inline-copy mono"
              onClick={() => void handleCopy("vault-bar", VAULT_CONTRACT_ID)}
              title="Copiar ID del contrato Vault"
            >
              <span>Vault {shortenAddress(VAULT_CONTRACT_ID, 4, 5)}</span>
              {copiedId === "vault-bar" ? <Check size={12} /> : <Copy size={12} />}
            </button>
            <span className="strip-sep">·</span>
            <button
              type="button"
              className="inline-copy mono"
              onClick={() => void handleCopy("inv-bar", INVESTOR_CONTRACT_ID)}
              title="Copiar ID del contrato Inversor"
            >
              <span>Investor {shortenAddress(INVESTOR_CONTRACT_ID, 4, 5)}</span>
              {copiedId === "inv-bar" ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>

          <div className="status-strip-right tabular">
            <span className="status-dot" />
            {latestEvent ? (
              <>
                <span>
                  Reciente: <strong className="mono">{latestEvent.headline}</strong>
                </span>
                <span className="strip-sep">·</span>
                <span className="mono">Bloque #{latestEvent.ledger}</span>
                {latestEvent.txHash && (
                  <>
                    <span className="strip-sep">·</span>
                    <a
                      href={`https://stellar.expert/explorer/testnet/tx/${latestEvent.txHash}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver en StellarExpert <ExternalLink size={11} />
                    </a>
                  </>
                )}
              </>
            ) : (
              <span>Conectado a Stellar Soroban Testnet</span>
            )}
          </div>
        </section>

        {/* Detailed Contract Registry & On-Chain Event Feed */}
        <section className="details-grid">
          <div className="panel" id="contratos">
            <div className="panel-head">
              <div className="panel-title-group">
                <h2 className="panel-title">Contratos en Stellar Testnet</h2>
                <span className="code-chip">#[contractclient]</span>
              </div>
            </div>

            <div className="contract-row">
              <div>
                <div className="contract-name">Vault (Bóveda de Rendimiento)</div>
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
            </div>

            <div className="contract-row">
              <div>
                <div className="contract-name">Contrato Inversor (try_*)</div>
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
            </div>

            <div className="contract-row">
              <div>
                <div className="contract-name">Token Nativo XLM (SAC Testnet)</div>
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
            </div>
          </div>

          <div className="panel" id="eventos">
            <div className="panel-head">
              <div className="panel-title-group">
                <h2 className="panel-title">Eventos On-Chain Recientes</h2>
                <span className="code-chip">#[contractevent]</span>
              </div>
            </div>

            {events.length === 0 ? (
              <div className="empty-state">
                {isLoading
                  ? "Consultando eventos en Stellar Testnet..."
                  : "Todavía no hay eventos recientes en la ventana de ledgers."}
              </div>
            ) : (
              <ul className="event-list">
                {events.map((ev) => (
                  <li key={ev.id} className="event-item">
                    <div>
                      <div className="event-headline tabular">{ev.headline}</div>
                      <div className="event-detail tabular">{ev.detail}</div>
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
                          <span>tx</span>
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
    </div>
  );
}
