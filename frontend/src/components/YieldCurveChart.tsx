import { useId, useState } from "react";
import { PRICE_SCALE, formatSharePrice, formatXlm } from "../lib/bovedaMeta";

type ChartStage = "deposit" | "actual" | "simulated";

interface YieldCurveChartProps {
  currentPriceScaled: bigint;
  projectedPriceScaled: bigint;
  simYieldXlm: number;
  onChangeSimYield: (xlm: number) => void;
  depositedXlm: bigint;
  currentUserValue: bigint;
  projectedUserValue: bigint;
  userDelta: bigint;
}

const QUICK_YIELDS = [1, 5, 10, 25];

export function YieldCurveChart({
  currentPriceScaled,
  projectedPriceScaled,
  simYieldXlm,
  onChangeSimYield,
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

  const span = Math.max(simPrice - basePrice, 0.05);
  const yMin = basePrice - span * 0.14;
  const yMax = simPrice + span * 0.44;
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
  const x1 = padLeft + plotW * 0.46;
  const x2 = padLeft + plotW;

  const y0 = mapY(basePrice);
  const y1 = mapY(actualPrice);
  const y2 = mapY(simPrice);
  const baselineY = padTop + plotH;

  const areaPath = `M ${x0} ${baselineY} L ${x0} ${y0} L ${x1} ${y1} L ${x1} ${baselineY} Z`;

  const activeCaption = (() => {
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

  return (
    <div
      className="yield-stage"
      aria-label={`Curva de precio por share: base 1.0000 XLM, actual ${formatSharePrice(currentPriceScaled)} XLM, proyectado ${formatSharePrice(projectedPriceScaled)} XLM`}
    >
      <div className="yield-canvas">
        <svg
          className="yield-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id={`area-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#28b873" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#28b873" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guide rules */}
          <line x1={padLeft} y1={y2} x2={x2} y2={y2} stroke="#1a1f28" strokeWidth="1" />
          <line x1={padLeft} y1={y1} x2={x2} y2={y1} stroke="#1a1f28" strokeWidth="1" />
          <line x1={padLeft} y1={y0} x2={x2} y2={y0} stroke="#1a1f28" strokeWidth="1" />

          {/* Vertical marker tick at actual point */}
          <line
            x1={x1}
            y1={y1}
            x2={x1}
            y2={baselineY}
            stroke="#262c38"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Soft jade wash under realized curve */}
          <path d={areaPath} fill={`url(#area-${gradId})`} className="curve-motion" />

          {/* Solid realized trajectory */}
          <line
            x1={x0}
            y1={y0}
            x2={x1}
            y2={y1}
            stroke="#f2f4f7"
            strokeWidth="2.2"
            strokeLinecap="round"
            className="curve-motion"
          />

          {/* Dashed projected trajectory */}
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke="#28b873"
            strokeWidth="2.2"
            strokeDasharray="3 4"
            strokeLinecap="round"
            className="curve-motion"
          />

          {/* Stage nodes */}
          <circle
            cx={x0}
            cy={y0}
            r={focusedStage === "deposit" ? 4.5 : 3}
            fill={focusedStage === "deposit" ? "#f2f4f7" : "#8792a3"}
            className="curve-motion"
          />

          <circle
            cx={x1}
            cy={y1}
            r="8"
            fill="#28b873"
            fillOpacity={focusedStage === "actual" ? 0.28 : 0.14}
            className="curve-motion"
          />
          <circle
            cx={x1}
            cy={y1}
            r="4.2"
            fill="#f2f4f7"
            className="curve-motion"
          />

          <circle
            cx={x2}
            cy={y2}
            r={focusedStage === "simulated" ? 4.8 : 3.8}
            fill="#0b0d10"
            stroke="#28b873"
            strokeWidth="2.2"
            className="curve-motion"
          />

          {/* Desktop point labels (lifted clear of the trajectory) */}
          <text
            x={x0}
            y={y0 - 16}
            className="curve-label curve-label--muted curve-desktop-only"
          >
            1.0000
          </text>

          <text
            x={x1}
            y={Math.max(16, y1 - 16)}
            textAnchor="middle"
            className="curve-label curve-label--primary curve-desktop-only"
          >
            {formatSharePrice(currentPriceScaled)} actual
          </text>

          <text
            x={x2 - 2}
            y={Math.max(16, y2 - 15)}
            textAnchor="end"
            className="curve-label curve-label--projected curve-desktop-only"
          >
            {formatSharePrice(projectedPriceScaled)} (+{simYieldXlm} XLM)
          </text>

          {/* Right Y-axis ticks */}
          <text x={width - 2} y={y2 + 4} textAnchor="end" className="curve-axis curve-desktop-only">
            {simPrice.toFixed(4)} XLM
          </text>
          {Math.abs(y1 - y2) > 16 && (
            <text x={width - 2} y={y1 + 4} textAnchor="end" className="curve-axis curve-desktop-only">
              {actualPrice.toFixed(4)} XLM
            </text>
          )}
          {Math.abs(y0 - y1) > 16 && (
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
          onMouseEnter={() => setFocusedStage("deposit")}
          onFocus={() => setFocusedStage("deposit")}
          onClick={() => setFocusedStage("deposit")}
        >
          <span>Depósito</span>
          <span className="stage-price">1.0000</span>
        </button>
        <button
          type="button"
          className={`stage-btn tabular ${focusedStage === "actual" ? "stage-btn--active" : ""}`}
          onMouseEnter={() => setFocusedStage("actual")}
          onFocus={() => setFocusedStage("actual")}
          onClick={() => setFocusedStage("actual")}
        >
          <span>Actual</span>
          <span className="stage-price">{formatSharePrice(currentPriceScaled)}</span>
        </button>
        <button
          type="button"
          className={`stage-btn tabular ${focusedStage === "simulated" ? "stage-btn--active" : ""}`}
          onMouseEnter={() => setFocusedStage("simulated")}
          onFocus={() => setFocusedStage("simulated")}
          onClick={() => setFocusedStage("simulated")}
        >
          <span>Proyectado</span>
          <span className="stage-price stage-price--jade">
            {formatSharePrice(projectedPriceScaled)}
          </span>
        </button>
      </div>

      {/* Live readout + Interactive accrue scrubber */}
      <div className="scrubber-block" id="simulador">
        <div className="scrubber-readout tabular">
          <span className="scrubber-copy">
            {activeCaption.label}: <strong>{activeCaption.value}</strong>
          </span>
          <span className="scrubber-delta">{activeCaption.delta}</span>
        </div>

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
                }}
              >
                +{amt}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
