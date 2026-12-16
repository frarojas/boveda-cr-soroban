import { useId, useState } from "react";
import {
  PRICE_SCALE,
  computeMultiInvestorFairness,
  formatApyPercent,
  formatSharePrice,
  formatXlm,
  projectApyReturns,
  xlmToStroops,
  type PriceHistoryPoint,
} from "../lib/bovedaMeta";

type ChartStage = "deposit" | "actual" | "simulated";
type SimulatorTab = "accrue" | "apy" | "fairness";

interface YieldCurveChartProps {
  historyPoints: PriceHistoryPoint[];
  currentPriceScaled: bigint;
  projectedPriceScaled: bigint;
  estimatedApyBps: number;
  simYieldXlm: number;
  onChangeSimYield: (xlm: number) => void;
  depositedXlm: bigint;
  userShares: bigint;
  currentUserValue: bigint;
  projectedUserValue: bigint;
  userDelta: bigint;
  simSpotlighted?: boolean;
  onSimulatorInteract?: () => void;
}

interface PlottedNode {
  key: string;
  x: number;
  y: number;
  label: string;
  priceScaled: bigint;
  ledger?: number;
  stage: ChartStage;
  isProjected?: boolean;
}

const QUICK_YIELDS = [1, 5, 10, 25];

export function YieldCurveChart({
  historyPoints,
  currentPriceScaled,
  projectedPriceScaled,
  estimatedApyBps,
  simYieldXlm,
  onChangeSimYield,
  depositedXlm,
  userShares,
  currentUserValue,
  projectedUserValue,
  userDelta,
  simSpotlighted = false,
  onSimulatorInteract,
}: YieldCurveChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [focusedStage, setFocusedStage] = useState<ChartStage>("simulated");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [simTab, setSimTab] = useState<SimulatorTab>("accrue");

  const realized =
    historyPoints.length >= 2
      ? historyPoints
      : [
          { label: "Depósito", priceScaled: BigInt(PRICE_SCALE) },
          { label: "Actual", priceScaled: currentPriceScaled },
        ];

  const realizedValues = realized.map((p) => Number(p.priceScaled) / PRICE_SCALE);
  const basePrice = realizedValues[0] ?? 1.0;
  const actualPrice = Math.max(
    basePrice,
    realizedValues[realizedValues.length - 1] ?? Number(currentPriceScaled) / PRICE_SCALE
  );
  const simPrice = Math.max(actualPrice, Number(projectedPriceScaled) / PRICE_SCALE);

  const minVal = Math.min(basePrice, ...realizedValues);
  const maxVal = Math.max(simPrice, ...realizedValues);
  const span = Math.max(maxVal - minVal, 0.05);
  const yMin = minVal - span * 0.14;
  const yMax = maxVal + span * 0.44;
  const yRange = Math.max(yMax - yMin, 0.01);

  const width = 620;
  const height = 186;
  const padLeft = 10;
  const padRight = 84;
  const padTop = 34;
  const padBottom = 16;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const mapY = (val: number) =>
    padTop + plotH - ((val - yMin) / yRange) * plotH;

  const x0 = padLeft;
  // Realized history occupies left 54% when multi-step, or 46% for 2 points
  const realizedSpanW = realized.length > 2 ? plotW * 0.54 : plotW * 0.46;
  const xActual = padLeft + realizedSpanW;
  const xSim = padLeft + plotW;

  const realizedCoords = realized.map((pt, idx) => {
    const ratio = realized.length > 1 ? idx / (realized.length - 1) : 0;
    return {
      x: padLeft + ratio * realizedSpanW,
      y: mapY(Number(pt.priceScaled) / PRICE_SCALE),
      point: pt,
    };
  });

  const y0 = realizedCoords[0].y;
  const yActual = realizedCoords[realizedCoords.length - 1].y;
  const ySim = mapY(simPrice);
  const baselineY = padTop + plotH;

  const allNodes: PlottedNode[] = [
    ...realizedCoords.map((c, idx) => ({
      key: `real-${idx}-${c.point.ledger ?? idx}`,
      x: c.x,
      y: c.y,
      label: c.point.label,
      priceScaled: c.point.priceScaled,
      ledger: c.point.ledger,
      stage: (idx === 0 ? "deposit" : "actual") as ChartStage,
    })),
    {
      key: "projected",
      x: xSim,
      y: ySim,
      label: `Proyectado (+${simYieldXlm} XLM)`,
      priceScaled: projectedPriceScaled,
      stage: "simulated",
      isProjected: true,
    },
  ];

  const hoveredNode =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < allNodes.length
      ? allNodes[hoveredIdx]
      : null;

  const polylineStr = realizedCoords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath = [
    `M ${x0} ${baselineY}`,
    ...realizedCoords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`),
    `L ${xActual.toFixed(1)} ${baselineY}`,
    "Z",
  ].join(" ");

  const hasUserPosition = depositedXlm > 0n || currentUserValue > 0n;
  const sample100ProjectedXlm = (100 * simPrice).toFixed(2);
  const apyPrincipalBasis =
    currentUserValue > 0n ? currentUserValue : xlmToStroops(100);
  const apyHorizons = projectApyReturns(apyPrincipalBasis, estimatedApyBps);
  const fairness = computeMultiInvestorFairness(simYieldXlm, 100);

  const computeNodeUserValue = (node: PlottedNode): string => {
    if (!hasUserPosition || userShares <= 0n) {
      const sampleVal = (100 * Number(node.priceScaled)) / PRICE_SCALE;
      return `100 XLM → ${sampleVal.toFixed(2)} XLM`;
    }
    if (node.isProjected) {
      return `${formatXlm(projectedUserValue)} XLM`;
    }
    const valStroops = (userShares * node.priceScaled) / BigInt(PRICE_SCALE);
    return `${formatXlm(valStroops)} XLM`;
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let minDist = Infinity;
    for (let i = 0; i < allNodes.length; i++) {
      const dist = Math.abs(allNodes[i].x - svgX);
      if (dist < minDist) {
        minDist = dist;
        nearest = i;
      }
    }
    setHoveredIdx(nearest);
    setFocusedStage(allNodes[nearest].stage);
  };

  const activeCaption = (() => {
    if (!hasUserPosition) {
      return {
        label: `Cuenta sin shares aún · con accrue(+${simYieldXlm} XLM) el share subiría a ${formatSharePrice(projectedPriceScaled)} XLM`,
        value: `100 XLM → ${sample100ProjectedXlm} XLM`,
        delta: "Vista previa",
      };
    }
    if (focusedStage === "deposit") {
      return {
        label: "Entrada inicial a 1.0000 XLM por share",
        value: `${formatXlm(depositedXlm)} XLM`,
        delta: "Capital base",
      };
    }
    if (focusedStage === "actual") {
      const gain = currentUserValue - depositedXlm;
      return {
        label: `Posición actual a ${formatSharePrice(currentPriceScaled)} XLM por share`,
        value: `${formatXlm(currentUserValue)} XLM`,
        delta: `${gain >= 0n ? "+" : ""}${formatXlm(gain)} XLM ganados`,
      };
    }
    return {
      label: `Si el admin distribuye +${simYieldXlm} XLM`,
      value: `${formatXlm(projectedUserValue)} XLM`,
      delta: `+${formatXlm(userDelta)} XLM adicionales`,
    };
  })();

  const tooltipLeftPct = hoveredNode
    ? Math.min(78, Math.max(18, (hoveredNode.x / width) * 100))
    : 50;

  return (
    <div
      className="yield-stage"
      aria-label={`Curva de precio por share: base ${basePrice.toFixed(4)} XLM, actual ${formatSharePrice(currentPriceScaled)} XLM, proyectado ${formatSharePrice(projectedPriceScaled)} XLM`}
    >
      <div
        className="yield-canvas"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {hoveredNode && (
          <div
            className="chart-tooltip tabular"
            style={{ left: `${tooltipLeftPct}%` }}
            role="status"
          >
            <div className="chart-tooltip-head">
              <span>{hoveredNode.label}</span>
              {hoveredNode.ledger && (
                <span className="chart-tooltip-ledger mono">#{hoveredNode.ledger}</span>
              )}
            </div>
            <div className="chart-tooltip-body">
              <strong className={hoveredNode.isProjected ? "chart-tooltip-jade" : ""}>
                {formatSharePrice(hoveredNode.priceScaled)} XLM/share
              </strong>
              <span className="chart-tooltip-sep">·</span>
              <span>{computeNodeUserValue(hoveredNode)}</span>
            </div>
          </div>
        )}

        <svg
          className="yield-svg yield-svg--interactive"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          preserveAspectRatio="xMidYMid meet"
          onPointerMove={handleSvgPointerMove}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          <defs>
            <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#28b873" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#28b873" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guide rules */}
          <line x1={padLeft} y1={ySim} x2={xSim} y2={ySim} stroke="#1a1f28" strokeWidth="1" />
          <line x1={padLeft} y1={yActual} x2={xSim} y2={yActual} stroke="#1a1f28" strokeWidth="1" />
          <line x1={padLeft} y1={y0} x2={xSim} y2={y0} stroke="#1a1f28" strokeWidth="1" />

          {/* Vertical marker tick at current on-chain point */}
          <line
            x1={xActual}
            y1={yActual}
            x2={xActual}
            y2={baselineY}
            stroke="#262c38"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Interactive hover crosshair */}
          {hoveredNode && (
            <g className="chart-crosshair" pointerEvents="none">
              <line
                x1={hoveredNode.x}
                y1={padTop - 6}
                x2={hoveredNode.x}
                y2={baselineY}
                stroke="#28b873"
                strokeOpacity="0.65"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              <circle
                cx={hoveredNode.x}
                cy={hoveredNode.y}
                r="10"
                fill="#28b873"
                fillOpacity="0.22"
              />
            </g>
          )}

          {/* Soft jade wash under realized trajectory */}
          <path d={areaPath} fill={`url(#area-${gradId})`} className="curve-motion" />

          {/* Solid realized trajectory (supports multiple historical accrue steps) */}
          <polyline
            points={polylineStr}
            fill="none"
            stroke="#f2f4f7"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="curve-motion"
          />

          {/* Dashed projected trajectory */}
          <line
            x1={xActual}
            y1={yActual}
            x2={xSim}
            y2={ySim}
            stroke="#28b873"
            strokeWidth="2.2"
            strokeDasharray="3 4"
            strokeLinecap="round"
            className="curve-motion"
          />

          {/* Intermediate historical accrue nodes */}
          {realizedCoords.slice(1, -1).map((c, idx) => (
            <circle
              key={`hist-${idx}-${c.point.ledger ?? idx}`}
              cx={c.x}
              cy={c.y}
              r="3.2"
              fill="#f2f4f7"
              stroke="#0b0d10"
              strokeWidth="1.2"
              className="curve-motion"
            />
          ))}

          {/* Base node */}
          <circle
            cx={x0}
            cy={y0}
            r={focusedStage === "deposit" ? 4.5 : 3}
            fill={focusedStage === "deposit" ? "#f2f4f7" : "#8792a3"}
            className="curve-motion"
          />

          {/* Actual node */}
          <circle
            cx={xActual}
            cy={yActual}
            r="8"
            fill="#28b873"
            fillOpacity={focusedStage === "actual" ? 0.28 : 0.14}
            className="curve-motion"
          />
          <circle
            cx={xActual}
            cy={yActual}
            r="4.2"
            fill="#f2f4f7"
            className="curve-motion"
          />

          {/* Simulated node */}
          <circle
            cx={xSim}
            cy={ySim}
            r={focusedStage === "simulated" ? 4.8 : 3.8}
            fill="#0b0d10"
            stroke="#28b873"
            strokeWidth="2.2"
            className="curve-motion"
          />

          {/* Desktop point labels (dim slightly while tooltip is open so they never clash) */}
          <g style={{ opacity: hoveredNode ? 0.32 : 1, transition: "opacity 140ms ease" }}>
            <text
              x={x0}
              y={y0 - 16}
              className="curve-label curve-label--muted curve-desktop-only"
            >
              {basePrice.toFixed(4)}
            </text>

            <text
              x={xActual}
              y={Math.max(16, yActual - 16)}
              textAnchor="middle"
              className="curve-label curve-label--primary curve-desktop-only"
            >
              {formatSharePrice(currentPriceScaled)} actual
            </text>

            <text
              x={xSim - 2}
              y={Math.max(16, ySim - 15)}
              textAnchor="end"
              className="curve-label curve-label--projected curve-desktop-only"
            >
              {formatSharePrice(projectedPriceScaled)} (+{simYieldXlm} XLM)
            </text>
          </g>

          {/* Right Y-axis ticks */}
          <text x={width - 2} y={ySim + 4} textAnchor="end" className="curve-axis curve-desktop-only">
            {simPrice.toFixed(4)} XLM
          </text>
          {Math.abs(yActual - ySim) > 16 && (
            <text x={width - 2} y={yActual + 4} textAnchor="end" className="curve-axis curve-desktop-only">
              {actualPrice.toFixed(4)} XLM
            </text>
          )}
          {Math.abs(y0 - yActual) > 16 && (
            <text x={width - 2} y={y0 + 4} textAnchor="end" className="curve-axis curve-desktop-only">
              {basePrice.toFixed(4)} XLM
            </text>
          )}
        </svg>
      </div>

      {/* Stage selector aligned to curve nodes */}
      <div className="stage-bar" role="group" aria-label="Etapas del rendimiento">
        <button
          type="button"
          className={`stage-btn tabular ${focusedStage === "deposit" ? "stage-btn--active" : ""}`}
          onMouseEnter={() => {
            setFocusedStage("deposit");
            setHoveredIdx(0);
          }}
          onMouseLeave={() => setHoveredIdx(null)}
          onFocus={() => setFocusedStage("deposit")}
          onClick={() => setFocusedStage("deposit")}
        >
          <span>Depósito</span>
          <span className="stage-price">{basePrice.toFixed(4)}</span>
        </button>
        <button
          type="button"
          className={`stage-btn tabular ${focusedStage === "actual" ? "stage-btn--active" : ""}`}
          onMouseEnter={() => {
            setFocusedStage("actual");
            setHoveredIdx(realizedCoords.length - 1);
          }}
          onMouseLeave={() => setHoveredIdx(null)}
          onFocus={() => setFocusedStage("actual")}
          onClick={() => setFocusedStage("actual")}
        >
          <span>Actual{realized.length > 2 ? ` (${realized.length - 1} hitos)` : ""}</span>
          <span className="stage-price">{formatSharePrice(currentPriceScaled)}</span>
        </button>
        <button
          type="button"
          className={`stage-btn tabular ${focusedStage === "simulated" ? "stage-btn--active" : ""}`}
          onMouseEnter={() => {
            setFocusedStage("simulated");
            setHoveredIdx(allNodes.length - 1);
          }}
          onMouseLeave={() => setHoveredIdx(null)}
          onFocus={() => setFocusedStage("simulated")}
          onClick={() => setFocusedStage("simulated")}
        >
          <span>Proyectado</span>
          <span className="stage-price stage-price--jade">
            {formatSharePrice(projectedPriceScaled)}
          </span>
        </button>
      </div>

      {/* Live readout + Interactive accrue scrubber / APY time projection */}
      <div
        className={`scrubber-block ${simSpotlighted ? "section-spotlight" : ""}`}
        id="simulador"
      >
        <div className="scrubber-header">
          <div className="scrubber-readout tabular">
            {simTab === "accrue" ? (
              <>
                <span className="scrubber-copy">
                  {activeCaption.label}: <strong>{activeCaption.value}</strong>
                </span>
                <span className="scrubber-delta">{activeCaption.delta}</span>
              </>
            ) : simTab === "apy" ? (
              <>
                <span className="scrubber-copy">
                  {currentUserValue > 0n
                    ? `Proyección sobre tu posición (${formatXlm(apyPrincipalBasis)} XLM)`
                    : "Proyección ejemplo sobre 100.00 XLM"}
                </span>
                <span className="scrubber-delta">
                  APY actual {formatApyPercent(estimatedApyBps)}
                </span>
              </>
            ) : (
              <>
                <span className="scrubber-copy">
                  Demo ERC-4626: ambos depositan <strong>100 XLM</strong> (antes y después de{" "}
                  <code className="mono">accrue(+{simYieldXlm})</code>)
                </span>
                <span className="scrubber-delta">
                  Dilución a Inversor A: {formatXlm(fairness.dilutionStroops, 2)} XLM
                </span>
              </>
            )}
          </div>

          <div className="sim-mode-switch" role="tablist" aria-label="Modo de simulación">
            <button
              type="button"
              role="tab"
              aria-selected={simTab === "accrue"}
              className={`sim-tab ${simTab === "accrue" ? "sim-tab--active" : ""}`}
              onClick={() => {
                setSimTab("accrue");
                onSimulatorInteract?.();
              }}
            >
              Simular accrue
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={simTab === "apy"}
              className={`sim-tab ${simTab === "apy" ? "sim-tab--active" : ""}`}
              onClick={() => {
                setSimTab("apy");
                onSimulatorInteract?.();
              }}
            >
              Proyección APY
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={simTab === "fairness"}
              className={`sim-tab ${simTab === "fairness" ? "sim-tab--active" : ""}`}
              onClick={() => {
                setSimTab("fairness");
                onSimulatorInteract?.();
              }}
            >
              Equidad 2 inv.
            </button>
          </div>
        </div>

        {simTab === "accrue" ? (
          <div className="scrubber-controls">
            <label htmlFor="accrue-range" className="scrubber-label tabular">
              Simular <code className="mono">accrue</code> (+{simYieldXlm} XLM)
            </label>
            <input
              id="accrue-range"
              type="range"
              min={1}
              max={50}
              step={1}
              value={simYieldXlm}
              onChange={(e) => {
                setFocusedStage("simulated");
                onChangeSimYield(Number(e.target.value));
                onSimulatorInteract?.();
              }}
              className="yield-range"
            />
            <div className="quick-snaps" role="group" aria-label="Montos rápidos de simulación">
              {QUICK_YIELDS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={`snap-btn tabular ${simYieldXlm === amt ? "snap-btn--active" : ""}`}
                  onClick={() => {
                    setFocusedStage("simulated");
                    onChangeSimYield(amt);
                    onSimulatorInteract?.();
                  }}
                >
                  +{amt}
                </button>
              ))}
            </div>
          </div>
        ) : simTab === "apy" ? (
          <div className="apy-horizons tabular" aria-label="Proyección por horizonte temporal">
            {apyHorizons.map((h) => (
              <div key={h.days} className="apy-horizon-item">
                <span className="apy-horizon-label">{h.label}</span>
                <span className="apy-horizon-val">
                  {formatXlm(h.projectedValueStroops)} XLM
                </span>
                <span className="apy-horizon-profit">
                  +{formatXlm(h.profitStroops)} XLM
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="fairness-grid tabular" aria-label="Comparativa de equidad entre dos inversores">
            <div className="fairness-card">
              <div className="fairness-head">
                <span className="fairness-name">Inversor A · entra a {formatSharePrice(fairness.priceBeforeScaled)}</span>
                <span className="fairness-tag fairness-tag--jade">+{formatXlm(fairness.aliceProfitStroops)} XLM</span>
              </div>
              <div className="fairness-metrics">
                <span>Recibe <strong>{formatXlm(fairness.aliceSharesStroops, 4)}</strong> shares</span>
                <span>Valor final: <strong>{formatXlm(fairness.aliceValueAfterBob)} XLM</strong></span>
              </div>
            </div>
            <div className="fairness-card">
              <div className="fairness-head">
                <span className="fairness-name">Inversor B · entra a {formatSharePrice(fairness.priceAfterScaled)}</span>
                <span className="fairness-tag">Sin diluir a A</span>
              </div>
              <div className="fairness-metrics">
                <span>Recibe <strong>{formatXlm(fairness.bobSharesStroops, 4)}</strong> shares</span>
                <span>Valor inicial: <strong>{formatXlm(fairness.bobValueAfterBob)} XLM</strong></span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
