import { useMemo, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import type { OfferingView } from "../hooks/useDeskData.ts";
import {
  computeTickMetrics,
  formatBpsPct,
  formatMilliPct,
  formatPricePer100,
  formatUsd,
  NUM_TICKS,
} from "../lib/treasuryMath.ts";

interface YieldAndDemandChartProps {
  offering: OfferingView;
  selectedTick: number;
  onSelectTick: (tick: number) => void;
}

const SVG_W = 680;
const SVG_H = 224;
const PAD_LEFT = 54;
const PAD_RIGHT = 52;
const PAD_TOP = 28;
const PAD_BOTTOM = 36;
const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_H - PAD_TOP - PAD_BOTTOM;

function formatCompactUsd(amount: bigint): string {
  const usd = Number(amount) / 1_000_000;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(usd % 1_000_000 === 0 ? 0 : 1)}M`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)}k`;
  return `$${usd.toFixed(0)}`;
}

export function YieldAndDemandChart({
  offering,
  selectedTick,
  onSelectTick,
}: YieldAndDemandChartProps) {
  const isFinalized = offering.phase === "Finalized";
  const [hoveredTick, setHoveredTick] = useState<number | null>(null);
  const [hoveredNonComp, setHoveredNonComp] = useState(false);

  const ticks = useMemo(
    () =>
      Array.from({ length: NUM_TICKS }, (_, tick) => {
        const rateBps = offering.baseRateBps + tick * offering.tickStepBps;
        const m = computeTickMetrics(rateBps, offering.termDays);
        return {
          tick,
          rateBps,
          pricePer100: m.pricePer100,
          beyMilli: Number(m.investmentRateMilliPct),
          demand: isFinalized ? offering.clearingResults.clearBuckets[tick] ?? 0n : 0n,
        };
      }),
    [offering, isFinalized]
  );

  // ----- MODE B: FINALIZED CLEARED DEMAND DISTRIBUTION -----
  if (isFinalized) {
    const res = offering.clearingResults;
    const totalCols = NUM_TICKS + 1; // col 0 = Non-Comp, cols 1..16 = ticks 0..15
    const colW = PLOT_W / totalCols;
    const barW = Math.max(10, colW * 0.62);

    const maxValRaw = ticks.reduce(
      (max, t) => (t.demand > max ? t.demand : max),
      res.acceptedNonComp > 0n ? res.acceptedNonComp : 100_000_000_000n
    );
    const maxVal = maxValRaw > 0n ? maxValRaw : 100_000_000_000n;
    // Pad Y axis slightly above peak bar
    const yMax = (maxVal * 120n) / 100n;

    const getXCenter = (colIdx: number) => PAD_LEFT + colIdx * colW + colW / 2;
    const getY = (val: bigint) => {
      const ratio = Number(val) / Number(yMax);
      return PAD_TOP + PLOT_H - Math.max(0, Math.min(1, ratio)) * PLOT_H;
    };

    const stopOutCol = res.stopOutTick + 1;
    const stopOutX = getXCenter(stopOutCol);
    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({
      y: PAD_TOP + PLOT_H - f * PLOT_H,
      label: formatCompactUsd((yMax * BigInt(Math.round(f * 100))) / 100n),
    }));

    const activeInfo = hoveredNonComp
      ? {
          title: "Non-competitive (accepted)",
          rate: formatBpsPct(res.highRateBps, 3),
          price: formatPricePer100(res.pricePer100),
          demand: formatUsd(res.acceptedNonComp, 0),
          alloc: `${formatBpsPct(res.nonCompProrationBps, 2)}`,
        }
      : hoveredTick !== null
      ? (() => {
          const item = ticks[hoveredTick];
          const allocPct =
            res.acceptedComp <= 0n || hoveredTick > res.stopOutTick
              ? "0.00%"
              : hoveredTick === res.stopOutTick
              ? formatBpsPct(res.allottedAtHighBps, 2)
              : "100.00%";
          return {
            title: `Tick ${String(hoveredTick).padStart(2, "0")}`,
            rate: formatBpsPct(item.rateBps, 3),
            price: formatPricePer100(item.pricePer100),
            demand: formatUsd(item.demand, 0),
            alloc: allocPct,
          };
        })()
      : null;

    const pillW = 148;
    const clampedPillX = Math.max(
      PAD_LEFT,
      Math.min(SVG_W - PAD_RIGHT - pillW, stopOutX - pillW / 2)
    );

    return (
      <div className="desk-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-[13px] font-semibold text-[#0F172A]">
              Cleared demand distribution &amp; stop-out cutoff
            </h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-[#64748B]">
              {activeInfo ? (
                <>
                  <span className="font-medium text-[#0F172A]">{activeInfo.title}</span>
                  <span>
                    Rate <strong className="font-num font-medium text-[#0F172A]">{activeInfo.rate}</strong>
                  </span>
                  <span>
                    Price <strong className="font-num font-medium text-[#0F172A]">${activeInfo.price}</strong>
                  </span>
                  <span>
                    Demand <strong className="font-num font-medium text-[#0F172A]">{activeInfo.demand}</strong>
                  </span>
                  <span>
                    Fill <strong className="font-num font-medium text-[#065F46]">{activeInfo.alloc}</strong>
                  </span>
                </>
              ) : (
                <>
                  <span>
                    Stop-out{" "}
                    <strong className="font-num font-semibold text-[#065F46]">
                      {formatBpsPct(res.highRateBps, 3)}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Price{" "}
                    <strong className="font-num font-medium text-[#0F172A]">
                      ${formatPricePer100(res.pricePer100)}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Allotted at high{" "}
                    <strong className="font-num font-medium text-[#0F172A]">
                      {formatBpsPct(res.allottedAtHighBps, 2)}
                    </strong>
                  </span>
                </>
              )}
            </div>
          </div>

          <span className="badge-verified">
            <ShieldCheck className="w-3 h-3" />
            KMS signature verified
          </span>
        </div>

        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label="Cleared demand distribution across yield ticks"
          >
            {/* Horizontal gridlines */}
            {yTicks.map((yt, idx) => (
              <g key={idx}>
                <line
                  x1={PAD_LEFT}
                  x2={SVG_W - PAD_RIGHT}
                  y1={yt.y}
                  y2={yt.y}
                  stroke={idx === 0 ? "#CBD5E1" : "#E4E5EA"}
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={PAD_LEFT - 8}
                  y={yt.y + 3.5}
                  textAnchor="end"
                  className="fill-[#64748B] text-[10px]"
                  style={{ fontFamily: "JetBrains Mono, monospace" }}
                >
                  {yt.label}
                </text>
              </g>
            ))}

            {/* Non-Comp vs Competitive subtle separator */}
            <line
              x1={PAD_LEFT + colW}
              x2={PAD_LEFT + colW}
              y1={PAD_TOP}
              y2={PAD_TOP + PLOT_H}
              stroke="#E4E5EA"
              strokeWidth="1"
            />

            {/* Stop-Out Vertical Cutoff Line */}
            <line
              x1={stopOutX}
              x2={stopOutX}
              y1={PAD_TOP - 2}
              y2={PAD_TOP + PLOT_H}
              stroke="#065F46"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <rect
              x={clampedPillX}
              y={4}
              width={pillW}
              height={19}
              rx={9.5}
              fill="#ECFDF5"
              stroke="#A7F3D0"
            />
            <text
              x={clampedPillX + pillW / 2}
              y={17}
              textAnchor="middle"
              className="fill-[#065F46] text-[9.5px] font-medium"
              style={{ fontFamily: "JetBrains Mono, monospace" }}
            >
              Stop-out {formatBpsPct(res.highRateBps, 3)}
            </text>

            {/* Non-Competitive Accepted Bar (Col 0) */}
            <g
              onMouseEnter={() => {
                setHoveredNonComp(true);
                setHoveredTick(null);
              }}
              onMouseLeave={() => setHoveredNonComp(false)}
              className="cursor-pointer"
            >
              <rect
                x={PAD_LEFT}
                y={PAD_TOP}
                width={colW}
                height={PLOT_H}
                fill={hoveredNonComp ? "rgba(6,95,70,0.06)" : "transparent"}
              />
              {res.acceptedNonComp > 0n ? (
                <rect
                  x={getXCenter(0) - barW / 2}
                  y={getY(res.acceptedNonComp)}
                  width={barW}
                  height={Math.max(2, PAD_TOP + PLOT_H - getY(res.acceptedNonComp))}
                  rx={2}
                  fill="#0F172A"
                />
              ) : (
                <rect
                  x={getXCenter(0) - barW / 2}
                  y={PAD_TOP + PLOT_H - 2}
                  width={barW}
                  height={2}
                  fill="#CBD5E1"
                />
              )}
              <text
                x={getXCenter(0)}
                y={SVG_H - 16}
                textAnchor="middle"
                className="fill-[#475569] text-[9.5px] font-medium"
                style={{ fontFamily: "Plus Jakarta Sans, sans-serif" }}
              >
                NC
              </text>
            </g>

            {/* Competitive Tick Bars (Cols 1..16) */}
            {ticks.map((item) => {
              const colIdx = item.tick + 1;
              const cx = getXCenter(colIdx);
              const isWinning = res.acceptedComp > 0n && item.tick <= res.stopOutTick;
              const isStopOut = item.tick === res.stopOutTick;
              const isHovered = hoveredTick === item.tick;
              const barY = item.demand > 0n ? getY(item.demand) : PAD_TOP + PLOT_H - 2;
              const barH =
                item.demand > 0n ? Math.max(2, PAD_TOP + PLOT_H - barY) : 2;
              const showLabel =
                item.tick === 0 ||
                item.tick === 4 ||
                item.tick === 8 ||
                item.tick === 12 ||
                item.tick === 15 ||
                isStopOut;

              return (
                <g
                  key={item.tick}
                  onMouseEnter={() => {
                    setHoveredTick(item.tick);
                    setHoveredNonComp(false);
                  }}
                  onMouseLeave={() => setHoveredTick(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={PAD_LEFT + colIdx * colW}
                    y={PAD_TOP}
                    width={colW}
                    height={PLOT_H}
                    fill={isHovered ? "rgba(15,23,42,0.04)" : "transparent"}
                  />
                  <rect
                    x={cx - barW / 2}
                    y={barY}
                    width={barW}
                    height={barH}
                    rx={item.demand > 0n ? 2 : 0}
                    fill={
                      item.demand === 0n
                        ? "#CBD5E1"
                        : isWinning
                        ? "#065F46"
                        : "#94A3B8"
                    }
                    opacity={hoveredTick !== null && !isHovered ? 0.55 : 1}
                  />
                  {showLabel && (
                    <text
                      x={cx}
                      y={SVG_H - 16}
                      textAnchor="middle"
                      className={
                        isStopOut
                          ? "fill-[#065F46] text-[9.5px] font-semibold"
                          : "fill-[#64748B] text-[9.5px]"
                      }
                      style={{ fontFamily: "JetBrains Mono, monospace" }}
                    >
                      {(item.rateBps / 100).toFixed(2)}%
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 pt-2.5 border-t border-[#E4E5EA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0F172A]" />
              Non-competitive accepted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#065F46]" />
              Accepted competitive
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-[2px] bg-[#94A3B8]" />
              Unfilled
            </span>
          </div>
          <span>Individual bids remain encrypted forever</span>
        </div>
      </div>
    );
  }

  // ----- MODE A: OPEN INTERACTIVE YIELD & ISSUE PRICE CURVE -----
  const activeTick = hoveredTick !== null ? hoveredTick : selectedTick;
  const activePoint = ticks[activeTick] ?? ticks[0];

  const minBey = ticks[0].beyMilli;
  const maxBey = ticks[ticks.length - 1].beyMilli;
  const beyPad = Math.max(80, Math.round((maxBey - minBey) * 0.14));
  const yMin = minBey - beyPad;
  const yMax = maxBey + beyPad;

  const minPrice = ticks[ticks.length - 1].pricePer100;
  const maxPrice = ticks[0].pricePer100;

  const getX = (tick: number) => PAD_LEFT + (tick / (NUM_TICKS - 1)) * PLOT_W;
  const getY = (beyMilli: number) =>
    PAD_TOP + PLOT_H - ((beyMilli - yMin) / Math.max(1, yMax - yMin)) * PLOT_H;

  const linePath = ticks
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${getX(pt.tick).toFixed(2)} ${getY(pt.beyMilli).toFixed(2)}`)
    .join(" ");

  const areaPath = `${linePath} L ${getX(NUM_TICKS - 1).toFixed(2)} ${(PAD_TOP + PLOT_H).toFixed(2)} L ${getX(0).toFixed(2)} ${(PAD_TOP + PLOT_H).toFixed(2)} Z`;

  const selectedX = getX(selectedTick);
  const selectedY = getY(ticks[selectedTick].beyMilli);
  const hoveredX = hoveredTick !== null ? getX(hoveredTick) : null;
  const hoveredY = hoveredTick !== null ? getY(ticks[hoveredTick].beyMilli) : null;

  const yGridLevels = [0, 0.33, 0.66, 1].map((f) => {
    const val = Math.round(yMin + f * (yMax - yMin));
    const approxPrice =
      minPrice +
      ((maxPrice - minPrice) * BigInt(Math.round((1 - f) * 1000))) / 1000n;
    return {
      y: getY(val),
      yieldLabel: `${(val / 1000).toFixed(2)}%`,
      priceLabel: `$${(Number(approxPrice) / 1_000_000).toFixed(2)}`,
    };
  });

  const colHitW = PLOT_W / (NUM_TICKS - 1);

  return (
    <div className="desk-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-[13px] font-semibold text-[#0F172A]">
            Indicative yield &amp; issue price curve
          </h3>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-[#64748B]">
            <span>
              {hoveredTick !== null ? "Preview" : "Selected"} rate{" "}
              <strong className="font-num font-semibold text-[#0F172A]">
                {formatBpsPct(activePoint.rateBps, 3)}
              </strong>
            </span>
            <span>·</span>
            <span>
              Issue price{" "}
              <strong className="font-num font-medium text-[#0F172A]">
                ${formatPricePer100(activePoint.pricePer100)}
              </strong>
            </span>
            <span>·</span>
            <span>
              365d yield{" "}
              <strong className="font-num font-medium text-[#065F46]">
                {formatMilliPct(activePoint.beyMilli)}
              </strong>
            </span>
          </div>
        </div>

        <span className="badge-sealed">
          <Lock className="w-3 h-3" />
          Order depth sealed
        </span>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Interactive 16-tick Treasury discount yield curve"
        >
          <defs>
            <linearGradient id="cedulaYieldFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0F172A" stopOpacity="0.11" />
              <stop offset="100%" stopColor="#0F172A" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines + dual axis labels */}
          {yGridLevels.map((gl, idx) => (
            <g key={idx}>
              <line
                x1={PAD_LEFT}
                x2={SVG_W - PAD_RIGHT}
                y1={gl.y}
                y2={gl.y}
                stroke={idx === 0 ? "#CBD5E1" : "#E4E5EA"}
                strokeDasharray={idx === 0 ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text
                x={PAD_LEFT - 8}
                y={gl.y + 3.5}
                textAnchor="end"
                className="fill-[#64748B] text-[9.5px]"
                style={{ fontFamily: "JetBrains Mono, monospace" }}
              >
                {gl.yieldLabel}
              </text>
              <text
                x={SVG_W - PAD_RIGHT + 8}
                y={gl.y + 3.5}
                textAnchor="start"
                className="fill-[#94A3B8] text-[9.5px]"
                style={{ fontFamily: "JetBrains Mono, monospace" }}
              >
                {gl.priceLabel}
              </text>
            </g>
          ))}

          {/* Axis micro labels */}
          <text
            x={PAD_LEFT}
            y={12}
            className="fill-[#64748B] text-[9.5px] font-medium"
            style={{ fontFamily: "Plus Jakarta Sans, sans-serif" }}
          >
            365d yield (BEY)
          </text>
          <text
            x={SVG_W - PAD_RIGHT}
            y={12}
            textAnchor="end"
            className="fill-[#94A3B8] text-[9.5px] font-medium"
            style={{ fontFamily: "Plus Jakarta Sans, sans-serif" }}
          >
            Price / $100
          </text>

          {/* Area + Curve */}
          <path d={areaPath} fill="url(#cedulaYieldFill)" />
          <path
            d={linePath}
            fill="none"
            stroke="#0F172A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Selected Tick Vertical Guide */}
          <line
            x1={selectedX}
            x2={selectedX}
            y1={PAD_TOP}
            y2={PAD_TOP + PLOT_H}
            stroke="#0F172A"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.45"
          />

          {/* Interactive Hover Column Highlight */}
          {hoveredX !== null && hoveredTick !== selectedTick && (
            <line
              x1={hoveredX}
              x2={hoveredX}
              y1={PAD_TOP}
              y2={PAD_TOP + PLOT_H}
              stroke="#64748B"
              strokeWidth="1"
              opacity="0.35"
            />
          )}

          {/* Points + X labels */}
          {ticks.map((pt) => {
            const cx = getX(pt.tick);
            const cy = getY(pt.beyMilli);
            const isSelected = pt.tick === selectedTick;
            const isHovered = pt.tick === hoveredTick;
            const showXLabel =
              pt.tick === 0 ||
              pt.tick === 3 ||
              pt.tick === 6 ||
              pt.tick === 9 ||
              pt.tick === 12 ||
              pt.tick === 15;

            return (
              <g
                key={pt.tick}
                onMouseEnter={() => setHoveredTick(pt.tick)}
                onMouseLeave={() => setHoveredTick(null)}
                onClick={() => onSelectTick(pt.tick)}
                className="cursor-pointer"
              >
                <rect
                  x={cx - colHitW / 2}
                  y={PAD_TOP}
                  width={colHitW}
                  height={PLOT_H + 22}
                  fill="transparent"
                />
                {!isSelected && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isHovered ? 4.5 : 2.5}
                    fill={isHovered ? "#0F172A" : "#FFFFFF"}
                    stroke="#0F172A"
                    strokeWidth="1.5"
                    opacity={isHovered ? 1 : 0.65}
                  />
                )}
                {showXLabel && (
                  <text
                    x={cx}
                    y={SVG_H - 15}
                    textAnchor="middle"
                    className={
                      isSelected
                        ? "fill-[#0F172A] text-[9.5px] font-semibold"
                        : "fill-[#64748B] text-[9.5px]"
                    }
                    style={{ fontFamily: "JetBrains Mono, monospace" }}
                  >
                    {(pt.rateBps / 100).toFixed(2)}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Selected Ring Marker (on top) */}
          <circle
            cx={selectedX}
            cy={selectedY}
            r={9}
            fill="#0F172A"
            opacity="0.1"
          />
          <circle
            cx={selectedX}
            cy={selectedY}
            r={5}
            fill="#0F172A"
            stroke="#FFFFFF"
            strokeWidth="2"
          />

          {/* Compact Hover Pill inside plot when hovering another tick */}
          {hoveredX !== null && hoveredY !== null && hoveredTick !== null && hoveredTick !== selectedTick && (
            <g className="pointer-events-none">
              <rect
                x={Math.max(PAD_LEFT, Math.min(SVG_W - PAD_RIGHT - 96, hoveredX - 48))}
                y={Math.max(PAD_TOP + 2, hoveredY - 28)}
                width={96}
                height={19}
                rx={4}
                fill="#0F172A"
              />
              <text
                x={Math.max(PAD_LEFT + 48, Math.min(SVG_W - PAD_RIGHT - 48, hoveredX))}
                y={Math.max(PAD_TOP + 15, hoveredY - 15)}
                textAnchor="middle"
                className="fill-white text-[9.5px] font-medium"
                style={{ fontFamily: "JetBrains Mono, monospace" }}
              >
                {formatBpsPct(ticks[hoveredTick].rateBps, 3)} · T{String(hoveredTick).padStart(2, "0")}
              </text>
            </g>
          )}
        </svg>
      </div>

      <div className="mt-2 pt-2.5 border-t border-[#E4E5EA] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
        <span>Click any point on the curve to set your competitive bid rate.</span>
        <span>Individual order book depth stays encrypted until close</span>
      </div>
    </div>
  );
}
