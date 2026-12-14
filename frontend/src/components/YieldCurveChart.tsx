import { useId, useState } from "react";
import { PRICE_SCALE, formatSharePrice, formatXlm } from "../lib/bovedaMeta";

type ChartStage = "deposit" | "actual" | "simulated";

interface YieldCurveChartProps {
  currentPriceScaled: bigint;
  projectedPriceScaled: bigint;
  simYieldXlm: number;
  depositedXlm: bigint;
  currentUserValue: bigint;
  projectedUserValue: bigint;
  userDelta: bigint;
}

export function YieldCurveChart({
  currentPriceScaled,
  projectedPriceScaled,
  simYieldXlm,
  depositedXlm,
  currentUserValue,
  projectedUserValue,
  userDelta,
}: YieldCurveChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [focusedStage, setFocusedStage] = useState<ChartStage>("simulated");

  const basePrice = 1.0;
  const actualPrice = Math.max(basePrice, Number(currentPriceScaled) / PRICE_SCALE);
  const simPrice = Math.max(actualPrice, Number(projectedPriceScaled) / PRICE_SCALE);

  // Calmer trajectory angle with clear headroom so point labels never collide with lines
  const span = Math.max(simPrice - basePrice, 0.05);
  const yMin = basePrice - span * 0.12;
  const yMax = simPrice + span * 0.42;
  const yRange = Math.max(yMax - yMin, 0.01);

  const width = 560;
  const height = 152;
  const padLeft = 10;
  const padRight = 82;
  const padTop = 30;
  const padBottom = 14;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const mapY = (val: number) =>
    padTop + plotH - ((val - yMin) / yRange) * plotH;

  const x0 = padLeft;
  const x1 = padLeft + plotW * 0.48;
  const x2 = padLeft + plotW;

  const y0 = mapY(basePrice);
  const y1 = mapY(actualPrice);
  const y2 = mapY(simPrice);
  const baselineY = padTop + plotH;

  const areaPath = `M ${x0} ${baselineY} L ${x0} ${y0} L ${x1} ${y1} L ${x1} ${baselineY} Z`;

  const activeCaption = (() => {
    if (focusedStage === "deposit") {
      return {
        label: "Base al depositar (1.0000 XLM/share):",
        value: `${formatXlm(depositedXlm)} XLM`,
        delta: "Entrada inicial",
      };
    }
    if (focusedStage === "actual") {
      const gain = currentUserValue - depositedXlm;
      return {
        label: `Posición actual (${formatSharePrice(currentPriceScaled)} XLM/share):`,
        value: `${formatXlm(currentUserValue)} XLM`,
        delta: `${gain >= 0n ? "+" : ""}${formatXlm(gain)} XLM devengado`,
      };
    }
    return {
      label: `Proyección tras accrue(+${simYieldXlm} XLM):`,
      value: `${formatXlm(projectedUserValue)} XLM`,
      delta: `+${formatXlm(userDelta)} XLM adicional`,
    };
  })();

  return (
    <div
      className="yield-chart-wrap"
      aria-label={`Curva de precio por share: base 1.0000 XLM, actual ${formatSharePrice(currentPriceScaled)} XLM, simulado ${formatSharePrice(projectedPriceScaled)} XLM`}
    >
      <div className="yield-chart-canvas">
        <svg
          className="yield-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Horizontal subtle gridlines */}
          <line x1={padLeft} y1={y2} x2={x2} y2={y2} stroke="#1b2029" strokeWidth="1" />
          <line x1={padLeft} y1={y1} x2={x2} y2={y1} stroke="#1b2029" strokeWidth="1" />
          <line x1={padLeft} y1={y0} x2={x2} y2={y0} stroke="#1b2029" strokeWidth="1" />

          {/* Soft emerald area wash strictly beneath realized segment */}
          <path d={areaPath} fill={`url(#area-${gradId})`} className="chart-anim" />

          {/* Solid realized trajectory: Base -> Actual */}
          <line
            x1={x0}
            y1={y0}
            x2={x1}
            y2={y1}
            stroke="#f8fafc"
            strokeWidth="2"
            strokeLinecap="round"
            className="chart-anim"
          />

          {/* Dashed projected trajectory: Actual -> Simulated */}
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#22c55e"
            strokeWidth="2"
            strokeDasharray="3 4"
            strokeLinecap="round"
            className="chart-anim"
          />

          {/* Interactive stage nodes */}
          <circle
            cx={x0}
            cy={y0}
            r={focusedStage === "deposit" ? 4.5 : 3}
            fill={focusedStage === "deposit" ? "#ffffff" : "#8792a3"}
            className="chart-anim"
          />

          <circle
            cx={x1}
            cy={y1}
            r="7.5"
            fill="#22c55e"
            fillOpacity={focusedStage === "actual" ? 0.28 : 0.16}
            className="chart-anim"
          />
          <circle
            cx={x1}
            cy={y1}
            r="4"
            fill="#ffffff"
            className="chart-anim"
          />

          <circle
            cx={x2}
            cy={y2}
            r={focusedStage === "simulated" ? 4.5 : 3.5}
            fill="#0f1218"
            stroke="#22c55e"
            strokeWidth="2"
            className="chart-anim"
          />

          {/* Desktop-crisp point annotations in tabular Manrope, lifted well clear of the slope */}
          <text
            x={x0}
            y={y0 - 15}
            className="chart-point-label chart-point-label--muted chart-svg-desktop-only"
          >
            1.0000
          </text>

          <text
            x={x1}
            y={Math.max(15, y1 - 15)}
            textAnchor="middle"
            className="chart-point-label chart-point-label--bright chart-svg-desktop-only"
          >
            {formatSharePrice(currentPriceScaled)} (Actual)
          </text>

          <text
            x={x2 - 2}
            y={Math.max(15, y2 - 14)}
            textAnchor="end"
            className="chart-point-label chart-point-label--calm chart-svg-desktop-only"
          >
            {formatSharePrice(projectedPriceScaled)} (Simulado +{simYieldXlm} XLM)
          </text>

          {/* Right-aligned Y-axis ticks (high contrast >=4.5:1) */}
          <text x={width - 2} y={y2 + 4} textAnchor="end" className="chart-axis chart-svg-desktop-only">
            {simPrice.toFixed(4)} XLM
          </text>
          {Math.abs(y1 - y2) > 15 && (
            <text x={width - 2} y={y1 + 4} textAnchor="end" className="chart-axis chart-svg-desktop-only">
              {actualPrice.toFixed(4)} XLM
            </text>
          )}
          {Math.abs(y0 - y1) > 15 && (
            <text x={width - 2} y={y0 + 4} textAnchor="end" className="chart-axis chart-svg-desktop-only">
              {basePrice.toFixed(4)} XLM
            </text>
          )}
        </svg>
      </div>

      {/* Crisp HTML stage strip (clickable/focusable on both desktop & mobile — never shrinks to 6px!) */}
      <div className="chart-stage-bar" role="group" aria-label="Etapas de la curva">
        <button
          type="button"
          className={`chart-stage-btn tabular ${focusedStage === "deposit" ? "chart-stage-btn--active" : ""}`}
          onMouseEnter={() => setFocusedStage("deposit")}
          onFocus={() => setFocusedStage("deposit")}
          onClick={() => setFocusedStage("deposit")}
        >
          <span>Depósito</span>
          <span className="chart-stage-price">1.0000</span>
        </button>
        <button
          type="button"
          className={`chart-stage-btn tabular ${focusedStage === "actual" ? "chart-stage-btn--active" : ""}`}
          onMouseEnter={() => setFocusedStage("actual")}
          onFocus={() => setFocusedStage("actual")}
          onClick={() => setFocusedStage("actual")}
        >
          <span>Actual</span>
          <span className="chart-stage-price">{formatSharePrice(currentPriceScaled)}</span>
        </button>
        <button
          type="button"
          className={`chart-stage-btn tabular ${focusedStage === "simulated" ? "chart-stage-btn--active" : ""}`}
          onMouseEnter={() => setFocusedStage("simulated")}
          onFocus={() => setFocusedStage("simulated")}
          onClick={() => setFocusedStage("simulated")}
        >
          <span>Simulado (+{simYieldXlm})</span>
          <span className="chart-stage-price chart-stage-price--emerald">
            {formatSharePrice(projectedPriceScaled)}
          </span>
        </button>
      </div>

      <div className="yield-chart-caption tabular">
        <span>
          {activeCaption.label} <strong>{activeCaption.value}</strong>
        </span>
        <span className="yield-chart-delta">{activeCaption.delta}</span>
      </div>
    </div>
  );
}
