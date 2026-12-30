import { useMemo, useState } from "react";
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
const SVG_H = 200;
const PAD_LEFT = 12;
const PAD_RIGHT = 12;
const PAD_TOP = 32;
const PAD_BOTTOM = 32;
const PLOT_W = SVG_W - PAD_LEFT - PAD_RIGHT;
const PLOT_H = SVG_H - PAD_TOP - PAD_BOTTOM;

const FINAL_PAD_LEFT = 56;
const FINAL_PAD_RIGHT = 12;
const FINAL_PLOT_W = SVG_W - FINAL_PAD_LEFT - FINAL_PAD_RIGHT;

function formatCompactUsd(amount: bigint): string {
  const usd = Number(amount) / 1_000_000;
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(usd % 1_000_000 === 0 ? 0 : 1)}M`;
  if (usd >= 1_000) return `$${Math.round(usd / 1_000)}k`;
  return `$${usd.toFixed(0)}`;
}

function formatShortPrice(pricePer100: bigint): string {
  return `$${(Number(pricePer100) / 1_000_000).toFixed(2)}`;
}

function formatShortDiscountPer100k(pricePer100: bigint): number {
  return Math.round(100_000 - Number(pricePer100) / 1_000);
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
          discountPer100k: formatShortDiscountPer100k(m.pricePer100),
          demand: isFinalized ? offering.clearingResults.clearBuckets[tick] ?? 0n : 0n,
        };
      }),
    [offering, isFinalized]
  );

  // ----- MODE B: FINALIZED CLEARED DEMAND DISTRIBUTION -----
  if (isFinalized) {
    const res = offering.clearingResults;
    const totalCols = NUM_TICKS + 1;
    const colW = FINAL_PLOT_W / totalCols;
    const barW = Math.max(14, colW * 0.66);

    const maxValRaw = ticks.reduce(
      (max, t) => (t.demand > max ? t.demand : max),
      res.acceptedNonComp > 0n ? res.acceptedNonComp : 100_000_000_000n
    );
    const maxVal = maxValRaw > 0n ? maxValRaw : 100_000_000_000n;
    const yMax = (maxVal * 118n) / 100n;

    const getXCenter = (colIdx: number) => FINAL_PAD_LEFT + colIdx * colW + colW / 2;
    const getY = (val: bigint) => {
      const ratio = Number(val) / Number(yMax);
      return PAD_TOP + PLOT_H - Math.max(0, Math.min(1, ratio)) * PLOT_H;
    };

    const stopOutCol = res.stopOutTick + 1;
    const stopOutX = getXCenter(stopOutCol);
    const yTicks = [0, 0.5, 1].map((f) => ({
      y: PAD_TOP + PLOT_H - f * PLOT_H,
      label: formatCompactUsd((yMax * BigInt(Math.round(f * 100))) / 100n),
    }));

    const activeInfo = hoveredNonComp
      ? {
          title: "Non-competitive",
          rate: formatBpsPct(res.highRateBps, 2),
          price: formatShortPrice(res.pricePer100),
          demand: formatUsd(res.acceptedNonComp, 0),
          alloc: formatBpsPct(res.nonCompProrationBps, 0),
        }
      : hoveredTick !== null
      ? (() => {
          const item = ticks[hoveredTick];
          const allocPct =
            res.acceptedComp <= 0n || hoveredTick > res.stopOutTick
              ? "0%"
              : hoveredTick === res.stopOutTick
              ? formatBpsPct(res.allottedAtHighBps, 0)
              : "100%";
          return {
            title: formatBpsPct(item.rateBps, 2),
            rate: formatBpsPct(item.rateBps, 2),
            price: formatShortPrice(item.pricePer100),
            demand: formatUsd(item.demand, 0),
            alloc: allocPct,
          };
        })()
      : null;

    const tagW = 128;
    const clampedTagX = Math.max(
      FINAL_PAD_LEFT,
      Math.min(SVG_W - FINAL_PAD_RIGHT - tagW, stopOutX - tagW / 2)
    );

    return (
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3 mb-4">
          <h2 className="text-[15px] font-semibold text-[#0F172A]">
            Cleared Demand Distribution
          </h2>
          <div className="text-sm text-[#475569] flex flex-wrap items-center gap-x-3 gap-y-1">
            {activeInfo ? (
              <>
                <span className="font-medium text-[#0F172A]">{activeInfo.title}</span>
                <span className="text-[#CBD5E1]">·</span>
                <span className="font-num text-[#0F172A]">{activeInfo.demand}</span>
                <span className="text-[#CBD5E1]">·</span>
                <span>
                  Fill <strong className="font-num font-medium text-[#047857]">{activeInfo.alloc}</strong>
                </span>
              </>
            ) : (
              <>
                <span>
                  Stop-out{" "}
                  <strong className="font-num font-semibold text-[#047857]">
                    {formatBpsPct(res.highRateBps, 2)}
                  </strong>
                </span>
                <span className="text-[#CBD5E1]">·</span>
                <span>
                  Price{" "}
                  <strong
                    className="font-num font-medium text-[#0F172A]"
                    title={`$${formatPricePer100(res.pricePer100)}`}
                  >
                    {formatShortPrice(res.pricePer100)}
                  </strong>
                </span>
                <span className="text-[#CBD5E1]">·</span>
                <span>
                  Allotted{" "}
                  <strong className="font-num font-medium text-[#0F172A]">
                    {formatBpsPct(res.allottedAtHighBps, 0)}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Cleared demand distribution across discount rates"
        >
          {yTicks.map((yt, idx) => (
            <g key={idx}>
              <line
                x1={FINAL_PAD_LEFT}
                x2={SVG_W - FINAL_PAD_RIGHT}
                y1={yt.y}
                y2={yt.y}
                stroke={idx === 0 ? "#CBD5E1" : "#E5E7EB"}
                strokeDasharray={idx === 0 ? undefined : "3 3"}
                strokeWidth="1"
              />
              <text
                x={FINAL_PAD_LEFT - 10}
                y={yt.y + 4}
                textAnchor="end"
                className="fill-[#64748B] text-[12px]"
                style={{ fontFamily: "IBM Plex Mono, monospace" }}
              >
                {yt.label}
              </text>
            </g>
          ))}

          <line
            x1={stopOutX}
            x2={stopOutX}
            y1={PAD_TOP - 4}
            y2={PAD_TOP + PLOT_H}
            stroke="#047857"
            strokeWidth="1.5"
            strokeDasharray="4 3"
          />
          <text
            x={clampedTagX + tagW / 2}
            y={18}
            textAnchor="middle"
            className="fill-[#047857] text-[12px] font-medium"
            style={{ fontFamily: "IBM Plex Mono, monospace" }}
          >
            Stop-out {formatBpsPct(res.highRateBps, 2)}
          </text>

          <g
            onMouseEnter={() => {
              setHoveredNonComp(true);
              setHoveredTick(null);
            }}
            onMouseLeave={() => setHoveredNonComp(false)}
            className="cursor-pointer"
          >
            <rect
              x={FINAL_PAD_LEFT}
              y={PAD_TOP}
              width={colW}
              height={PLOT_H}
              fill={hoveredNonComp ? "rgba(22,43,77,0.05)" : "transparent"}
            />
            <rect
              x={getXCenter(0) - barW / 2}
              y={res.acceptedNonComp > 0n ? getY(res.acceptedNonComp) : PAD_TOP + PLOT_H - 3}
              width={barW}
              height={
                res.acceptedNonComp > 0n
                  ? Math.max(3, PAD_TOP + PLOT_H - getY(res.acceptedNonComp))
                  : 3
              }
              rx={3}
              fill={res.acceptedNonComp > 0n ? "#162B4D" : "#E2E8F0"}
            />
            <text
              x={getXCenter(0)}
              y={SVG_H - 8}
              textAnchor="middle"
              className="fill-[#475569] text-[12px] font-medium"
              style={{ fontFamily: "IBM Plex Sans, sans-serif" }}
            >
              NC
            </text>
          </g>

          {ticks.map((item) => {
            const colIdx = item.tick + 1;
            const cx = getXCenter(colIdx);
            const isWinning = res.acceptedComp > 0n && item.tick <= res.stopOutTick;
            const isStopOut = item.tick === res.stopOutTick;
            const isHovered = hoveredTick === item.tick;
            const barY = item.demand > 0n ? getY(item.demand) : PAD_TOP + PLOT_H - 3;
            const barH = item.demand > 0n ? Math.max(3, PAD_TOP + PLOT_H - barY) : 3;
            const showLabel =
              item.tick === 0 ||
              item.tick === 5 ||
              item.tick === 10 ||
              item.tick === 15;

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
                  x={FINAL_PAD_LEFT + colIdx * colW}
                  y={PAD_TOP}
                  width={colW}
                  height={PLOT_H}
                  fill="transparent"
                />
                <rect
                  x={cx - barW / 2}
                  y={barY}
                  width={barW}
                  height={barH}
                  rx={3}
                  fill={
                    item.demand === 0n
                      ? "#E2E8F0"
                      : isWinning
                      ? "#047857"
                      : "#CBD5E1"
                  }
                  opacity={hoveredTick !== null && !isHovered ? 0.55 : 1}
                />
                {showLabel && (
                  <text
                    x={cx}
                    y={SVG_H - 8}
                    textAnchor="middle"
                    className={
                      isStopOut
                        ? "fill-[#047857] text-[12px] font-semibold"
                        : "fill-[#64748B] text-[12px]"
                    }
                    style={{ fontFamily: "IBM Plex Mono, monospace" }}
                  >
                    {(item.rateBps / 100).toFixed(2)}%
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        <div className="mt-3 flex flex-wrap items-center gap-6 text-[13px] text-[#64748B]">
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#162B4D]" />
            Non-competitive
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#047857]" />
            Accepted
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-[2px] bg-[#CBD5E1]" />
            Unfilled
          </span>
        </div>
      </div>
    );
  }

  // ----- MODE A: OPEN INTERACTIVE 16-COLUMN DISCOUNT SPECTRUM -----
  const activeTick = hoveredTick !== null ? hoveredTick : selectedTick;
  const activePoint = ticks[activeTick] ?? ticks[0];

  const minDisc = ticks[0].discountPer100k;
  const maxDisc = ticks[ticks.length - 1].discountPer100k;
  const span = Math.max(1, maxDisc - minDisc);
  const colW = PLOT_W / NUM_TICKS;
  const barW = Math.min(28, colW * 0.68);

  const getBarHeight = (disc: number) => {
    // Visual baseline scales clearly from 34% to 84% of plot height across offered rates
    const norm = (disc - minDisc) / span;
    return PLOT_H * (0.34 + norm * 0.50);
  };

  const labelTicks = new Set([0, 5, 10, 15]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
        <div>
          <div className="text-[13px] text-[#64748B]">Bid discount rate</div>
          <div className="font-num text-[28px] font-semibold text-[#162B4D] leading-none mt-1.5">
            {formatBpsPct(activePoint.rateBps, 2)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-[#475569]">
          <div>
            <span className="text-[#64748B]">Issue price </span>
            <strong
              className="font-num font-semibold text-[#0F172A]"
              title={`$${formatPricePer100(activePoint.pricePer100)} per $100 par`}
            >
              {formatShortPrice(activePoint.pricePer100)}
            </strong>
          </div>
          <div>
            <span className="text-[#64748B]">Annualized yield </span>
            <strong className="font-num font-semibold text-[#047857]">
              {formatMilliPct(activePoint.beyMilli)}
            </strong>
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className="w-full h-auto block select-none"
        role="img"
        aria-label="Interactive discount spectrum across offered rates"
      >
        {/* Crisp single baseline rule */}
        <line
          x1={PAD_LEFT}
          x2={SVG_W - PAD_RIGHT}
          y1={PAD_TOP + PLOT_H}
          y2={PAD_TOP + PLOT_H}
          stroke="#CBD5E1"
          strokeWidth="1"
        />

        {ticks.map((pt) => {
          const cx = PAD_LEFT + pt.tick * colW + colW / 2;
          const barH = getBarHeight(pt.discountPer100k);
          const barY = PAD_TOP + PLOT_H - barH;
          const isSelected = pt.tick === selectedTick;
          const isHovered = pt.tick === hoveredTick;
          const isActiveLabel = isSelected || labelTicks.has(pt.tick);

          const calloutText = `+$${pt.discountPer100k.toLocaleString("en-US")} / $100k`;
          const clampedCalloutX = Math.max(
            PAD_LEFT + 60,
            Math.min(SVG_W - PAD_RIGHT - 60, cx)
          );

          return (
            <g
              key={pt.tick}
              onMouseEnter={() => setHoveredTick(pt.tick)}
              onMouseLeave={() => setHoveredTick(null)}
              onClick={() => onSelectTick(pt.tick)}
              className="cursor-pointer"
            >
              <rect
                x={PAD_LEFT + pt.tick * colW}
                y={PAD_TOP - 8}
                width={colW}
                height={PLOT_H + 34}
                fill="transparent"
              />
              <rect
                x={cx - barW / 2}
                y={barY}
                width={barW}
                height={barH}
                rx={4}
                fill={
                  isSelected
                    ? "#162B4D"
                    : isHovered
                    ? "#334155"
                    : "#E2E8F0"
                }
                style={{ transition: "fill 120ms ease" }}
              />
              {(isHovered || (hoveredTick === null && isSelected)) && (
                <g className="pointer-events-none">
                  <line
                    x1={cx}
                    x2={cx}
                    y1={22}
                    y2={barY - 4}
                    stroke={isSelected ? "#162B4D" : "#94A3B8"}
                    strokeWidth="1"
                    strokeDasharray="2 3"
                    opacity="0.45"
                  />
                  <text
                    x={clampedCalloutX}
                    y={15}
                    textAnchor="middle"
                    className={
                      isSelected
                        ? "fill-[#162B4D] text-[12px] font-semibold"
                        : "fill-[#334155] text-[12px] font-medium"
                    }
                    style={{ fontFamily: "IBM Plex Mono, monospace" }}
                  >
                    {calloutText}
                  </text>
                </g>
              )}
              {isActiveLabel && (isSelected || labelTicks.has(pt.tick)) && (
                // Avoid colliding label when selected is immediately adjacent to a fixed tick label
                (isSelected || !ticks.some((o) => o.tick === selectedTick && Math.abs(o.tick - pt.tick) === 1)) && (
                  <text
                    x={cx}
                    y={SVG_H - 8}
                    textAnchor="middle"
                    className={
                      isSelected
                        ? "fill-[#162B4D] text-[12px] font-semibold"
                        : "fill-[#64748B] text-[12px]"
                    }
                    style={{ fontFamily: "IBM Plex Mono, monospace" }}
                  >
                    {(pt.rateBps / 100).toFixed(2)}%
                  </text>
                )
              )}
            </g>
          );
        })}
      </svg>

      <p className="text-[13px] text-[#64748B] mt-3">
        Click any rate column to set your bid. Order book depth stays encrypted until close.
      </p>
    </div>
  );
}
