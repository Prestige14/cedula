import { useEffect, useMemo } from "react";
import { ExternalLink } from "lucide-react";
import type { Hex } from "viem";
import type { OfferingView, RepoPositionView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { useSeriesProofs } from "../hooks/useSeriesProofs.ts";
import { bscScanAddress, CONTRACTS } from "../lib/contracts.ts";
import {
  computeTickMetrics,
  formatAddress,
  formatBidToCover,
  formatBpsPct,
  formatMilliPct,
  formatPricePer100,
  formatUsd,
  formatUtcDate,
  NUM_TICKS,
} from "../lib/treasuryMath.ts";
import { RepoDeskView } from "./RepoDeskView.tsx";
import { YieldAndDemandChart } from "./YieldAndDemandChart.tsx";

export type DetailTab = "schedule" | "results" | "financing" | "terms";

interface YieldLadderAndResultsProps {
  offerings: OfferingView[];
  activeOffering?: OfferingView;
  selectedTick: number;
  detailTab: DetailTab;
  onChangeDetailTab: (tab: DetailTab) => void;
  onSelectSeries: (seriesId: bigint) => void;
  onSelectTick: (tick: number) => void;
  repoPoolHandle?: Hex;
  repoPositions: RepoPositionView[];
  readiness: DeskReadinessController;
  onRefresh: () => void;
  isLoading: boolean;
}

function formatRemainingWindow(closeTimestamp: bigint): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = Number(closeTimestamp) - now;
  if (diff <= 0) return "Closed";
  const days = Math.floor(diff / 86_400);
  const hours = Math.floor((diff % 86_400) / 3_600);
  const mins = Math.floor((diff % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function formatShortDate(unixSeconds: bigint): string {
  const n = Number(unixSeconds);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return new Date(n * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatShortPrice(pricePer100: bigint): string {
  return `$${(Number(pricePer100) / 1_000_000).toFixed(2)}`;
}

export function YieldLadderAndResults({
  offerings,
  activeOffering,
  selectedTick,
  detailTab,
  onChangeDetailTab,
  onSelectSeries,
  onSelectTick,
  repoPoolHandle,
  repoPositions,
  readiness,
  onRefresh,
  isLoading,
}: YieldLadderAndResultsProps) {
  const isFinalized = activeOffering?.phase === "Finalized";
  const seriesProofs = useSeriesProofs(activeOffering?.seriesId);

  useEffect(() => {
    if (!activeOffering) return;
    if (activeOffering.phase === "Finalized" && detailTab === "schedule") {
      onChangeDetailTab("results");
    } else if (
      activeOffering.phase !== "Finalized" &&
      (detailTab === "results" || detailTab === "financing")
    ) {
      onChangeDetailTab("schedule");
    }
  }, [activeOffering?.seriesId, activeOffering?.phase]);

  const remainingLabel = useMemo(
    () => (activeOffering ? formatRemainingWindow(activeOffering.closeTimestamp) : "—"),
    [activeOffering]
  );

  if (isLoading && offerings.length === 0) {
    return (
      <div className="py-16 space-y-3">
        <div className="h-4 w-48 bg-[#E5E7EB] rounded animate-pulse" />
        <p className="text-sm text-[#64748B]">Loading active offerings...</p>
      </div>
    );
  }

  if (!activeOffering) {
    return (
      <div className="py-16">
        <p className="text-sm text-[#64748B]">No offerings available.</p>
      </div>
    );
  }

  const res = activeOffering.clearingResults;
  const maxBucketDemand = isFinalized
    ? res.clearBuckets.reduce((m, b) => (b > m ? b : m), 1n)
    : 1n;
  const minRate = activeOffering.baseRateBps;
  const maxRate =
    activeOffering.baseRateBps + (NUM_TICKS - 1) * activeOffering.tickStepBps;
  const totalTendered = res.clearNonCompTotal + res.clearCompTotal;
  const totalAccepted = res.acceptedNonComp + res.acceptedComp;

  const detailTabs: Array<{ id: DetailTab; label: string }> = isFinalized
    ? [
        { id: "results", label: "Official Results" },
        { id: "schedule", label: "Cleared Book" },
        { id: "financing", label: "Overnight Financing" },
        { id: "terms", label: "Issue Terms" },
      ]
    : [
        { id: "schedule", label: "Rate Schedule" },
        { id: "terms", label: "Issue Terms" },
      ];

  return (
    <div className="space-y-8">
      {/* 1. Minimal Borderless Series Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB]">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          {offerings.map((off) => {
            const active = off.seriesId === activeOffering.seriesId;
            const offFinalized = off.phase === "Finalized";
            return (
              <button
                key={off.seriesId.toString()}
                type="button"
                onClick={() => onSelectSeries(off.seriesId)}
                className={`pb-3 inline-flex items-center gap-2 text-[15px] font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                  active
                    ? "border-[#162B4D] text-[#0F172A]"
                    : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    offFinalized ? "bg-[#047857]" : "bg-[#D97706]"
                  }`}
                />
                <span className="font-num">{off.symbol}</span>
                <span className="font-normal text-[#64748B]">
                  {offFinalized
                    ? `Settled · ${formatBpsPct(off.clearingResults.highRateBps, 2)}`
                    : off.phase}
                </span>
              </button>
            );
          })}
        </div>

        <a
          href={bscScanAddress(activeOffering.bondToken)}
          target="_blank"
          rel="noreferrer"
          className="pb-3 inline-flex items-center gap-1 text-sm text-[#64748B] hover:text-[#162B4D] whitespace-nowrap transition-colors"
        >
          <span>View contract</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* 2. Instrument Title Block (Single, Clean Hierarchy) */}
      <div>
        <h1 className="font-serif text-[32px] sm:text-[36px] font-medium text-[#0F172A] leading-[1.15] tracking-tight">
          {activeOffering.name}
        </h1>
        <p className="text-[16px] text-[#475569] mt-2">
          Single-price sealed-bid auction · {activeOffering.termDays}-day discount note
        </p>
      </div>

      {/* 3. Open 3-Column Key Figures Strip (Zero Box Nesting, Zero Line Breaks) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-6 border-y border-[#E5E7EB]">
        {isFinalized ? (
          <>
            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Clearing rate</div>
              <div className="font-num text-[26px] xl:text-[28px] font-semibold text-[#047857] leading-tight whitespace-nowrap">
                {formatBpsPct(res.highRateBps, 3)}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                Single stop-out rate
              </div>
            </div>

            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Issue price</div>
              <div
                className="font-num text-[26px] xl:text-[28px] font-semibold text-[#0F172A] leading-tight whitespace-nowrap"
                title={`$${formatPricePer100(res.pricePer100)} per $100 par`}
              >
                {formatShortPrice(res.pricePer100)}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                Per $100 par
              </div>
            </div>

            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Bid-to-cover</div>
              <div className="font-num text-[26px] xl:text-[28px] font-semibold text-[#0F172A] leading-tight whitespace-nowrap">
                {formatBidToCover(res.bidToCoverBps)}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                Allotted at high: {formatBpsPct(res.allottedAtHighBps, 0)}
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Offering size</div>
              <div className="font-num text-[26px] xl:text-[28px] font-semibold text-[#0F172A] leading-tight whitespace-nowrap">
                {formatUsd(activeOffering.offeringAmount, 0)}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                35% bidder limit
              </div>
            </div>

            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Discount rate range</div>
              <div className="font-num text-[26px] xl:text-[28px] font-semibold text-[#0F172A] leading-tight whitespace-nowrap">
                {formatBpsPct(minRate, 2)}–{formatBpsPct(maxRate, 2)}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                {activeOffering.tickStepBps} bps increments
              </div>
            </div>

            <div>
              <div className="text-sm text-[#64748B] mb-1.5">Closes in</div>
              <div className="font-num text-[26px] xl:text-[28px] font-semibold text-[#0F172A] leading-tight whitespace-nowrap">
                {remainingLabel}
              </div>
              <div className="text-sm text-[#64748B] mt-1 whitespace-nowrap">
                {formatShortDate(activeOffering.closeTimestamp)} UTC
              </div>
            </div>
          </>
        )}
      </div>

      {/* 4. Open-Canvas Visual Anchor Chart */}
      <YieldAndDemandChart
        offering={activeOffering}
        selectedTick={selectedTick}
        onSelectTick={onSelectTick}
      />

      {/* 5. Clean Borderless Section Tabs */}
      <div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-[#E5E7EB]">
          {detailTabs.map((t) => {
            const active = detailTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeDetailTab(t.id)}
                className={`py-3 text-[15px] font-medium border-b-2 -mb-px whitespace-nowrap transition-colors ${
                  active
                    ? "border-[#162B4D] text-[#162B4D]"
                    : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* OFFICIAL RESULTS */}
        {detailTab === "results" && isFinalized && (
          <div className="py-6 space-y-8">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h3 className="font-serif text-[22px] font-medium text-[#0F172A]">
                  Auction Clearing Announcement
                </h3>
                <p className="text-[15px] text-[#64748B] mt-1">
                  Aggregate demand verified by threshold signatures. Individual bids remain confidential.
                </p>
              </div>
              <a
                href={seriesProofs.clearingTx ?? bscScanAddress(CONTRACTS.cedulaDesk)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#047857] hover:underline shrink-0"
              >
                {seriesProofs.clearingTx ? "View proof" : "View contract events"}
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pb-6 border-b border-[#E5E7EB]">
              <div>
                <div className="text-sm text-[#64748B]">Stop-out rate</div>
                <div className="font-num text-[22px] font-semibold text-[#047857] mt-1">
                  {formatBpsPct(res.highRateBps, 3)}
                </div>
              </div>
              <div>
                <div className="text-sm text-[#64748B]">Median rate</div>
                <div className="font-num text-[22px] font-semibold text-[#0F172A] mt-1">
                  {formatBpsPct(res.medianRateBps, 3)}
                </div>
              </div>
              <div>
                <div className="text-sm text-[#64748B]">Low rate</div>
                <div className="font-num text-[22px] font-semibold text-[#0F172A] mt-1">
                  {formatBpsPct(res.lowRateBps, 3)}
                </div>
              </div>
              <div>
                <div className="text-sm text-[#64748B]">Annualized yield</div>
                <div className="font-num text-[22px] font-semibold text-[#0F172A] mt-1">
                  {formatMilliPct(res.investmentRateMilliPct)}
                </div>
              </div>
            </div>

            <div className="overflow-x-clip">
              <table className="w-full text-[15px] border-separate border-spacing-0">
                <thead>
                  <tr>
                    <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 text-left text-sm font-semibold text-[#475569]">
                      Order class
                    </th>
                    <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 text-right text-sm font-semibold text-[#475569]">
                      Tendered
                    </th>
                    <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 text-right text-sm font-semibold text-[#475569]">
                      Accepted
                    </th>
                  </tr>
                </thead>
                <tbody className="font-num">
                  <tr>
                    <td className="py-3.5 font-sans text-[#0F172A] border-b border-[#F1F5F9]">Competitive</td>
                    <td className="py-3.5 text-right text-[#334155] border-b border-[#F1F5F9]">{formatUsd(res.clearCompTotal, 2)}</td>
                    <td className="py-3.5 text-right text-[#0F172A] font-medium border-b border-[#F1F5F9]">{formatUsd(res.acceptedComp, 2)}</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 font-sans text-[#0F172A] border-b border-[#F1F5F9]">Non-competitive</td>
                    <td className="py-3.5 text-right text-[#334155] border-b border-[#F1F5F9]">{formatUsd(res.clearNonCompTotal, 2)}</td>
                    <td className="py-3.5 text-right text-[#0F172A] font-medium border-b border-[#F1F5F9]">{formatUsd(res.acceptedNonComp, 2)}</td>
                  </tr>
                  <tr className="font-semibold">
                    <td className="py-3.5 font-sans text-[#0F172A] border-t border-[#CBD5E1]">Total</td>
                    <td className="py-3.5 text-right text-[#0F172A] border-t border-[#CBD5E1]">{formatUsd(totalTendered, 2)}</td>
                    <td className="py-3.5 text-right text-[#0F172A] border-t border-[#CBD5E1]">{formatUsd(totalAccepted, 2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* RATE SCHEDULE / CLEARED BOOK (Zero Tick IDs, Sticky Table Header) */}
        {detailTab === "schedule" && (
          <div className="overflow-x-clip">
            <table className="w-full text-[15px] border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 pl-3 pr-3 text-left text-sm font-semibold text-[#475569]">
                    Discount Rate
                  </th>
                  <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 px-3 text-right text-sm font-semibold text-[#475569]">
                    Issue Price
                  </th>
                  <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 px-3 text-right text-sm font-semibold text-[#475569]">
                    Annualized Yield
                  </th>
                  <th className="sticky top-[108px] sm:top-16 z-20 bg-white/95 backdrop-blur-[2px] border-b border-[#E5E7EB] py-3.5 pl-3 pr-2 text-right text-sm font-semibold text-[#475569] w-[180px]">
                    {isFinalized ? "Cleared Demand" : ""}
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: NUM_TICKS }, (_, tick) => {
                  const rateBps =
                    activeOffering.baseRateBps + tick * activeOffering.tickStepBps;
                  const m = computeTickMetrics(rateBps, activeOffering.termDays);
                  const isSelected = !isFinalized && selectedTick === tick;
                  const isStopOut = isFinalized && tick === res.stopOutTick;
                  const isWinning =
                    isFinalized && res.acceptedComp > 0n && tick <= res.stopOutTick;
                  const bucketVal = isFinalized ? res.clearBuckets[tick] ?? 0n : 0n;
                  const pctBar =
                    isFinalized && bucketVal > 0n
                      ? Math.max(6, Number((bucketVal * 100n) / maxBucketDemand))
                      : 0;
                  const isLast = tick === NUM_TICKS - 1;
                  const cellBorder = isLast ? "" : "border-b border-[#F1F5F9]";

                  return (
                    <tr
                      key={tick}
                      onClick={() => {
                        if (!isFinalized) onSelectTick(tick);
                      }}
                      className={`group transition-colors ${
                        !isFinalized ? "cursor-pointer" : ""
                      } ${
                        isSelected
                          ? "bg-[#F8FAFC] shadow-[inset_3px_0_0_#162B4D]"
                          : isStopOut
                          ? "bg-[#ECFDF5]/70 shadow-[inset_3px_0_0_#047857]"
                          : !isFinalized
                          ? "hover:bg-[#F8FAFC]"
                          : ""
                      }`}
                    >
                      <td className={`py-3.5 pl-3 pr-3 font-num font-medium text-[#0F172A] ${cellBorder}`}>
                        <span className="inline-flex items-center gap-2.5">
                          <span>{formatBpsPct(m.rateBps, 2)}</span>
                          {isStopOut && (
                            <span className="font-sans text-[13px] font-medium text-[#047857]">
                              Stop-out
                            </span>
                          )}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-3 text-right font-num text-[#334155] ${cellBorder}`}
                        title={`$${formatPricePer100(m.pricePer100)} per $100 par`}
                      >
                        {formatShortPrice(m.pricePer100)}
                      </td>
                      <td className={`py-3.5 px-3 text-right font-num text-[#475569] ${cellBorder}`}>
                        {formatMilliPct(m.investmentRateMilliPct)}
                      </td>
                      <td className={`py-3.5 pl-3 pr-2 text-right ${cellBorder}`}>
                        {isFinalized ? (
                          <div className="inline-flex items-center justify-end gap-3 w-full max-w-[180px] ml-auto">
                            <div className="hidden sm:block flex-1 h-1.5 rounded-full bg-[#E5E7EB] overflow-hidden">
                              {pctBar > 0 && (
                                <div
                                  className={`h-full rounded-full ${
                                    isWinning ? "bg-[#047857]" : "bg-[#CBD5E1]"
                                  }`}
                                  style={{ width: `${pctBar}%` }}
                                />
                              )}
                            </div>
                            <span
                              className={`font-num text-[15px] min-w-[78px] text-right ${
                                bucketVal > 0n
                                  ? "text-[#0F172A] font-medium"
                                  : "text-[#94A3B8]"
                              }`}
                            >
                              {bucketVal > 0n ? formatUsd(bucketVal, 0) : "—"}
                            </span>
                          </div>
                        ) : isSelected ? (
                          <span className="inline-flex items-center rounded-md bg-[#162B4D] text-white text-[13px] font-medium px-2.5 py-0.5">
                            Selected
                          </span>
                        ) : (
                          <span className="hidden sm:inline opacity-0 group-hover:opacity-100 text-sm font-medium text-[#162B4D] transition-opacity">
                            Select
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* EMBEDDED OVERNIGHT FINANCING (Finalized Series Only) */}
        {detailTab === "financing" && isFinalized && (
          <RepoDeskView
            offering={activeOffering}
            repoPoolHandle={repoPoolHandle}
            repoPositions={repoPositions}
            readiness={readiness}
            onRefresh={onRefresh}
          />
        )}

        {/* ISSUE TERMS */}
        {detailTab === "terms" && (
          <div className="py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 text-[15px]">
              {[
                ["Series symbol", activeOffering.symbol, true],
                ["Tenor", `${activeOffering.termDays} days`, true],
                ["Offering size", formatUsd(activeOffering.offeringAmount, 2), true],
                [
                  "Maximum bidder award (35%)",
                  formatUsd(activeOffering.maxCompetitiveAward, 2),
                  true,
                ],
                [
                  "Non-competitive limit",
                  formatUsd(activeOffering.nonCompCapPerUser, 2),
                  true,
                ],
                [
                  "Auction close (UTC)",
                  formatUtcDate(activeOffering.closeTimestamp),
                  true,
                ],
                [
                  "Maturity date (UTC)",
                  formatUtcDate(activeOffering.maturityTimestamp),
                  true,
                ],
                ["Settlement currency", "Confidential USDC (ERC-7984)", false],
                [
                  "Note contract",
                  formatAddress(activeOffering.bondToken),
                  true,
                ],
                [
                  "Designated auditor",
                  formatAddress(activeOffering.auditor),
                  true,
                ],
                [
                  "Financing haircut",
                  formatBpsPct(activeOffering.repoHaircutBps, 2),
                  true,
                ],
                [
                  "Financing rate (Act/360)",
                  formatBpsPct(activeOffering.repoRateBps, 2),
                  true,
                ],
              ].map(([label, value, isMono]) => (
                <div
                  key={label as string}
                  className="flex items-center justify-between gap-4 py-3.5 border-b border-[#F1F5F9]"
                >
                  <span className="text-[#64748B]">{label}</span>
                  <span
                    className={
                      isMono
                        ? "font-num font-medium text-[#0F172A]"
                        : "font-medium text-[#0F172A]"
                    }
                  >
                    {value}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-5 flex flex-wrap items-center gap-6 text-[15px]">
              <a
                href={bscScanAddress(activeOffering.bondToken)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#162B4D] font-medium hover:underline"
              >
                View note contract
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#475569] hover:text-[#162B4D] hover:underline"
              >
                View settlement token contract
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
