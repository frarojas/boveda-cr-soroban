import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Landmark,
  Lock,
  LogOut,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useStellarWallet } from "./hooks/useStellarWallet";
import {
  DEMO_ADMIN_ADDRESS,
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

  const [vaultState, setVaultState] = useState<RawVaultState | null>(null);
  const [investorCount, setInvestorCount] = useState<number>(0);
  const [position, setPosition] = useState<RawPositionReport | null>(null);
  const [events, setEvents] = useState<VaultActivityEvent[]>([]);

  const [inspectAddress, setInspectAddress] = useState<string>(DEMO_ADMIN_ADDRESS);
  const [inspectDraft, setInspectDraft] = useState<string>(DEMO_ADMIN_ADDRESS);

  const [walletBalance, setWalletBalance] = useState<{
    funded: boolean;
    xlmBalance: number;
  } | null>(null);

  const [actionMode, setActionMode] = useState<ActionMode>("invest");
  const [amountInput, setAmountInput] = useState<string>("100");
  const [simYieldXlm, setSimYieldXlm] = useState<number>(5);
  const [adminYieldInput, setAdminYieldInput] = useState<string>("5");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isFunding, setIsFunding] = useState<boolean>(false);
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeAddress = wallet.address ?? inspectAddress;

  // Automatically switch inspected account to connected wallet upon connect
  useEffect(() => {
    if (wallet.address) {
      setInspectAddress(wallet.address);
      setInspectDraft(wallet.address);
    }
  }, [wallet.address]);

  const refreshAll = useCallback(
    async (targetAddr: string) => {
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
        setEvents(recentEvents);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "No se pudo consultar el estado en Stellar Testnet.";
        setNotice({ kind: "err", text: msg });
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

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
    if (!vaultState || !position) return null;
    const yieldStroops = xlmToStroops(simYieldXlm);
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
          ? "Bóveda pausada. Ahora los intentos de invest() devolverán VaultDepositFailed vía try_deposit."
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
      setNotice(null);
    } else {
      setNotice({
        kind: "err",
        text: "Ingresá una dirección pública Stellar válida (empieza con G y tiene 56 caracteres).",
      });
    }
  };

  const cliAccrueCommand = `stellar contract invoke --id ${VAULT_CONTRACT_ID} --source vaca-deployer --network testnet -- accrue --yield_amount 50000000`;

  return (
    <div className="treasury-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <Landmark size={19} strokeWidth={2.1} />
            </div>
            <div>
              <h1 className="brand-title">Bóveda Pura Vida</h1>
              <div className="brand-sub">
                <span
                  className={`status-dot ${vaultState?.paused ? "status-dot--paused" : ""}`}
                />
                <span>
                  Stellar Soroban Testnet ·{" "}
                  {vaultState?.paused ? "Bóveda pausada" : "Vault + Inversor activos"}
                </span>
              </div>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void refreshAll(activeAddress)}
              disabled={isLoading}
              aria-label="Actualizar datos on-chain"
            >
              <RefreshCw size={15} />
              <span>Actualizar</span>
            </button>

            {wallet.address ? (
              <>
                <div className="wallet-pill">
                  <Wallet size={14} />
                  <span className="mono">{shortenAddress(wallet.address, 5, 4)}</span>
                  {walletBalance && (
                    <span className="wallet-balance tabular">
                      {walletBalance.xlmBalance.toFixed(2)} XLM
                    </span>
                  )}
                </div>

                {walletBalance && (!walletBalance.funded || walletBalance.xlmBalance < 20) && (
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
                  className="btn btn-ghost"
                  onClick={() => void wallet.disconnect()}
                  aria-label="Desconectar wallet"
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
                <Wallet size={15} />
                <span>
                  {wallet.isConnecting ? "Conectando..." : "Conectar Wallet"}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="treasury-main">
        {wallet.error && (
          <div className="notice-bar notice-bar--err" role="alert">
            <div className="notice-content">
              <AlertCircle size={16} />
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
                <CheckCircle2 size={16} />
              ) : (
                <AlertCircle size={16} />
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

        {/* Unified KPI Ledger Strip */}
        <section className="ledger-strip" aria-label="Indicadores de la bóveda">
          <div className="ledger-cell">
            <span className="ledger-label">
              <TrendingUp size={14} />
              Precio por Share
            </span>
            <span className="ledger-value ledger-value--accent tabular">
              {vaultState ? `${formatSharePrice(vaultState.price_per_share)} XLM` : "—"}
            </span>
            <span className="ledger-meta tabular">
              {vaultState
                ? `Base 1.0000 · ${sharePriceDeltaPct >= 0 ? "+" : ""}${sharePriceDeltaPct.toFixed(2)}%`
                : "Cargando Testnet..."}
            </span>
          </div>

          <div className="ledger-cell">
            <span className="ledger-label">
              <Sparkles size={14} />
              APY Estimado
            </span>
            <span className="ledger-value tabular">
              {vaultState ? formatApyPercent(vaultState.estimated_apy_bps) : "—"}
            </span>
            <span className="ledger-meta tabular">
              {vaultState
                ? `${vaultState.accrue_count} evento${vaultState.accrue_count === 1 ? "" : "s"} accrue()`
                : "Calculado on-chain"}
            </span>
          </div>

          <div className="ledger-cell">
            <span className="ledger-label">
              <Landmark size={14} />
              Activos en Bóveda (TVL)
            </span>
            <span className="ledger-value tabular">
              {vaultState ? `${formatXlm(vaultState.total_assets)} XLM` : "—"}
            </span>
            <span className="ledger-meta tabular">
              {vaultState
                ? `${formatXlm(vaultState.total_shares)} shares · ${investorCount} inversor${investorCount === 1 ? "" : "es"}`
                : "Native XLM SAC"}
            </span>
          </div>

          <div className="ledger-cell">
            <span className="ledger-label">
              <ShieldCheck size={14} />
              Rendimiento Acumulado
            </span>
            <span className="ledger-value tabular">
              {vaultState ? `+${formatXlm(vaultState.total_yield_accrued)} XLM` : "—"}
            </span>
            <span className="ledger-meta">
              {vaultState?.paused
                ? "Estado: Pausada (solo retiros/lectura)"
                : "100% respaldado en XLM SAC"}
            </span>
          </div>
        </section>

        {/* Main 2-Column Workspace */}
        <section className="workspace-grid">
          {/* LEFT: Position + Accrue Simulator */}
          <div className="surface-panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Posición del Inversor</h2>
                <p className="panel-subtitle">
                  Lectura cross-contract en vivo vía{" "}
                  <span className="mono">investor.get_position()</span>
                </p>
              </div>
              {activeAddress === DEMO_ADMIN_ADDRESS && !wallet.address && (
                <span className="role-badge">Cuenta demo Testnet</span>
              )}
              {wallet.address && activeAddress === wallet.address && (
                <span className="role-badge role-badge--admin">Tu wallet</span>
              )}
            </div>

            {!wallet.address && (
              <form className="account-switcher" onSubmit={handleInspectSubmit}>
                <label htmlFor="inspect-addr" className="ledger-row-key">
                  Cuenta:
                </label>
                <input
                  id="inspect-addr"
                  className="account-input mono"
                  value={inspectDraft}
                  onChange={(e) => setInspectDraft(e.target.value)}
                  placeholder="G..."
                  aria-label="Dirección Stellar a consultar"
                />
                <button type="submit" className="btn btn-secondary">
                  Consultar
                </button>
              </form>
            )}

            <div className="panel-body">
              <div className="position-hero">
                <div>
                  <div className="position-hero-label">Valor actual de la posición</div>
                  <div className="position-hero-amount tabular">
                    {position ? formatXlm(position.current_value) : "0.00"}
                    <span className="position-hero-unit">XLM</span>
                  </div>
                </div>

                <div
                  className={`profit-tag tabular ${
                    !position || position.profit <= 0n ? "profit-tag--neutral" : ""
                  }`}
                >
                  <TrendingUp size={14} />
                  <span>
                    {position && position.profit >= 0n ? "+" : ""}
                    {position ? formatXlm(position.profit) : "0.00"} XLM (
                    {profitPct >= 0 ? "+" : ""}
                    {profitPct.toFixed(2)}%)
                  </span>
                </div>
              </div>

              <ul className="ledger-rows">
                <li className="ledger-row">
                  <span className="ledger-row-key">Shares acreditadas</span>
                  <span className="ledger-row-val tabular">
                    {position ? formatXlm(position.shares) : "0.00"} shares
                  </span>
                </li>
                <li className="ledger-row">
                  <span className="ledger-row-key">Capital depositado</span>
                  <span className="ledger-row-val tabular">
                    {position ? formatXlm(position.total_deposited) : "0.00"} XLM
                  </span>
                </li>
                <li className="ledger-row">
                  <span className="ledger-row-key">Capital retirado</span>
                  <span className="ledger-row-val tabular">
                    {position ? formatXlm(position.total_withdrawn) : "0.00"} XLM
                  </span>
                </li>
                <li className="ledger-row">
                  <span className="ledger-row-key">
                    Shares custodiadas por Contrato Inversor
                  </span>
                  <span className="ledger-row-val tabular">
                    {position ? formatXlm(position.investor_vault_shares) : "0.00"} shares
                  </span>
                </li>
              </ul>
            </div>

            {/* Interactive Accrue Impact Simulator */}
            <div className="simulator-section">
              <div className="simulator-head">
                <h3 className="simulator-title">
                  Simulador de <span className="mono">accrue(yield)</span>
                </h3>
                <div className="chip-group" role="group" aria-label="Monto simulado de accrue">
                  {SIM_YIELD_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      className={`chip tabular ${simYieldXlm === preset ? "chip--active" : ""}`}
                      onClick={() => setSimYieldXlm(preset)}
                    >
                      +{preset} XLM
                    </button>
                  ))}
                </div>
              </div>

              <div className="simulator-grid">
                <div>
                  <div className="sim-metric-label">Nuevo precio / share</div>
                  <div className="sim-metric-val tabular">
                    {accrueSimulation
                      ? `${formatSharePrice(accrueSimulation.nextPriceScaled)} XLM`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="sim-metric-label">Valor proyectado</div>
                  <div className="sim-metric-val tabular">
                    {accrueSimulation
                      ? `${formatXlm(accrueSimulation.nextUserValue)} XLM`
                      : "—"}
                  </div>
                </div>
                <div>
                  <div className="sim-metric-label">Incremento en posición</div>
                  <div className="sim-metric-val sim-metric-val--gain tabular">
                    {accrueSimulation
                      ? `+${formatXlm(accrueSimulation.userDelta)} XLM`
                      : "—"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Invest / Withdraw + Admin Accrue */}
          <div className="surface-panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Operar vía Contrato Inversor</h2>
                <p className="panel-subtitle">
                  Llama a la Bóveda con <span className="mono">#[contractclient]</span> y{" "}
                  <span className="mono">try_</span>
                </p>
              </div>
            </div>

            <div className="panel-body">
              <div className="segmented-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={actionMode === "invest"}
                  className={`tab-btn ${actionMode === "invest" ? "tab-btn--active" : ""}`}
                  onClick={() => {
                    setActionMode("invest");
                    setAmountInput("100");
                  }}
                >
                  Invertir XLM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={actionMode === "withdraw"}
                  className={`tab-btn ${actionMode === "withdraw" ? "tab-btn--active" : ""}`}
                  onClick={() => {
                    setActionMode("withdraw");
                    if (position && position.shares > 0n) {
                      setAmountInput(stroopsToXlm(position.shares).toFixed(2));
                    } else {
                      setAmountInput("50");
                    }
                  }}
                >
                  Retirar Shares
                </button>
              </div>

              <form onSubmit={handleActionSubmit}>
                <div className="field-label">
                  <label htmlFor="tx-amount">
                    {actionMode === "invest" ? "Monto a invertir" : "Shares a redimir"}
                  </label>
                  <span className="tabular">
                    {actionMode === "invest"
                      ? walletBalance
                        ? `Disponible: ${walletBalance.xlmBalance.toFixed(2)} XLM`
                        : "Native XLM Testnet"
                      : `Tus shares: ${position ? formatXlm(position.shares) : "0.00"}`}
                  </span>
                </div>

                <div className="amount-input-wrap">
                  <input
                    id="tx-amount"
                    type="number"
                    min="0.01"
                    step="any"
                    className="amount-input tabular"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="100"
                  />
                  <span className="amount-unit">
                    {actionMode === "invest" ? "XLM" : "SHARES"}
                  </span>
                </div>

                <div className="chip-group">
                  {actionMode === "invest" ? (
                    INVEST_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="chip tabular"
                        onClick={() => setAmountInput(String(preset))}
                      >
                        {preset} XLM
                      </button>
                    ))
                  ) : (
                    [25, 50, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className="chip tabular"
                        disabled={!position || position.shares <= 0n}
                        onClick={() => {
                          if (!position) return;
                          const portion =
                            (position.shares * BigInt(pct)) / 100n;
                          setAmountInput(stroopsToXlm(portion).toFixed(4));
                        }}
                      >
                        {pct}%
                      </button>
                    ))
                  )}
                </div>

                <div className="preview-strip">
                  <div className="preview-row">
                    <span className="preview-row-key">
                      {actionMode === "invest"
                        ? "Shares estimadas a recibir"
                        : "XLM estimados a recibir"}
                    </span>
                    <span className="preview-row-val tabular">
                      {actionMode === "invest"
                        ? `${formatXlm(actionPreview)} shares`
                        : `${formatXlm(actionPreview)} XLM`}
                    </span>
                  </div>
                  <div className="preview-row">
                    <span className="preview-row-key">Tipo de cambio actual</span>
                    <span className="preview-row-val tabular">
                      1 share ={" "}
                      {vaultState ? formatSharePrice(vaultState.price_per_share) : "1.0000"}{" "}
                      XLM
                    </span>
                  </div>
                  <div className="preview-row">
                    <span className="preview-row-key">Llamada cross-contract</span>
                    <span className="preview-row-val mono">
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
                  {actionMode === "invest" ? (
                    <ArrowUpRight size={16} />
                  ) : (
                    <ArrowDownLeft size={16} />
                  )}
                  <span>
                    {!wallet.address
                      ? "Conectar Wallet para operar"
                      : isSubmitting
                        ? "Firmando y confirmando en Testnet..."
                        : actionMode === "invest"
                          ? vaultState?.paused
                            ? "Bóveda pausada"
                            : "Invertir en la Bóveda"
                          : "Retirar a mi Wallet"}
                  </span>
                </button>
              </form>
            </div>

            {/* Admin Accrue & Pause Section */}
            <div className="admin-section">
              <div className="admin-header">
                <h3 className="admin-title">
                  <Lock size={14} />
                  <span>Panel Admin · accrue()</span>
                </h3>
                <span
                  className={`role-badge ${isAdminWallet ? "role-badge--admin" : ""}`}
                >
                  {isAdminWallet
                    ? "Admin autorizado"
                    : `Admin: ${shortenAddress(vaultState?.admin ?? DEMO_ADMIN_ADDRESS, 4, 4)}`}
                </span>
              </div>

              <div className="admin-controls">
                <input
                  type="number"
                  min="0.1"
                  step="any"
                  className="admin-yield-input tabular"
                  value={adminYieldInput}
                  onChange={(e) => setAdminYieldInput(e.target.value)}
                  aria-label="Rendimiento XLM para accrue"
                  disabled={!isAdminWallet || isSubmitting}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleAdminAccrue()}
                  disabled={!isAdminWallet || isSubmitting}
                >
                  <TrendingUp size={14} />
                  <span>Ejecutar accrue()</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleTogglePause()}
                  disabled={!isAdminWallet || isSubmitting}
                >
                  {vaultState?.paused ? <Play size={14} /> : <Pause size={14} />}
                  <span>{vaultState?.paused ? "Reanudar" : "Pausar"}</span>
                </button>
              </div>

              <div className="cli-box">
                <div className="cli-box-head">
                  <span>Ejecutar accrue(5 XLM) por Stellar CLI</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleCopy("cli", cliAccrueCommand)}
                  >
                    {copiedId === "cli" ? <Check size={12} /> : <Copy size={12} />}
                    <span>{copiedId === "cli" ? "Copiado" : "Copiar"}</span>
                  </button>
                </div>
                <code className="cli-code mono">{cliAccrueCommand}</code>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Band: Contract Registry + On-Chain Event Feed */}
        <section className="bottom-grid">
          <div className="surface-panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Contratos en Stellar Testnet</h2>
                <p className="panel-subtitle">
                  Direcciones verificables y arquitectura cross-contract
                </p>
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
                  className="icon-btn"
                  onClick={() => void handleCopy("vault", VAULT_CONTRACT_ID)}
                >
                  {copiedId === "vault" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedId === "vault" ? "Copiado" : "ID"}</span>
                </button>
                <a
                  href={VAULT_EXPERT_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                >
                  <span>Expert</span>
                  <ExternalLink size={12} />
                </a>
                <a
                  href={VAULT_LAB_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                >
                  <span>Lab</span>
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>

            <div className="contract-row">
              <div>
                <div className="contract-name">
                  Contrato Inversor (#[contractclient] + try_)
                </div>
                <div className="contract-id mono">{INVESTOR_CONTRACT_ID}</div>
              </div>
              <div className="contract-links">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleCopy("investor", INVESTOR_CONTRACT_ID)}
                >
                  {copiedId === "investor" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedId === "investor" ? "Copiado" : "ID"}</span>
                </button>
                <a
                  href={INVESTOR_EXPERT_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                >
                  <span>Expert</span>
                  <ExternalLink size={12} />
                </a>
                <a
                  href={INVESTOR_LAB_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="icon-btn"
                >
                  <span>Lab</span>
                  <ExternalLink size={12} />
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
                  className="icon-btn"
                  onClick={() => void handleCopy("xlm", NATIVE_XLM_SAC_ID)}
                >
                  {copiedId === "xlm" ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedId === "xlm" ? "Copiado" : "ID"}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="surface-panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Eventos On-Chain Recientes</h2>
                <p className="panel-subtitle">
                  Indexados directo desde Soroban RPC (<span className="mono">#[contractevent]</span>)
                </p>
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
                        >
                          tx ↗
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
