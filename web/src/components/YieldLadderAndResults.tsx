import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Lock,
  ShieldCheck,
} from "lucide-react";
import type { OfferingView } from "../hooks/useDeskData.ts";
import { bscScanAddress, CONTRACTS, DEPLOYMENT_TX_LINKS } from "../lib/contracts.ts";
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
import { YieldAndDemandChart } from "./YieldAndDemandChart.tsx";

type DetailTab = "ladder" | "results" | "terms";

interface YieldLadderAndResultsProps {
  offerings: OfferingView[];
  activeOffering?: OfferingView;
  selectedTick: number;
  onSelectSeries: (seriesId: bigint) => void;
  onSelectTick: (tick: number) => void;
  onOpenRepoForSeries: (seriesId: bigint) => void;
  isLoading: boolean;
}

function formatRemainingWindow(closeTimestamp: bigint): string {
  const now = Math.floor(Date.now() / 1000);
  const diff = Number(closeTimestamp) - now;
  if (diff <= 0) return "Closed";
  const days = Math.floor(diff / 86_400);
  const hours = Math.floor((diff % 86_400) / 3_600);
  const mins = Math.floor((diff % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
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

export function YieldLadderAndResults({
  offerings,
  activeOffering,
  selectedTick,
  onSelectSeries,
  onSelectTick,
  onOpenRepoForSeries,
  isLoading,
}: YieldLadderAndResultsProps) {
  const isFinalized = activeOffering?.phase === "Finalized";
  const [detailTab, setDetailTab] = useState<DetailTab>(
    isFinalized ? "results" : "ladder"
  );

  // Reset detail tab cleanly when switching between Open and Finalized series.
  useEffect(() => {
    if (!activeOffering) return;
    setDetailTab(activeOffering.phase === "Finalized" ? "results" : "ladder");
  }, [activeOffering?.seriesId, activeOffering?.phase]);

  const remainingLabel = useMemo(
    () => (activeOffering ? formatRemainingWindow(activeOffering.closeTimestamp) : "—"),
    [activeOffering]
  );

  if (isLoading && offerings.length === 0) {
    return (
      <div className="desk-card p-10 text-center space-y-2.5">
        <div className="h-2.5 w-32 bg-[#E4E5EA] rounded mx-auto animate-pulse" />
        <p className="text-xs text-[#64748B]">
          Loading active issuances from BNB Smart Chain Testnet...
        </p>
      </div>
    );
  }

  if (!activeOffering) {
    return (
      <div className="desk-card p-10 text-center">
        <p className="text-sm text-[#64748B]">No offerings found on CedulaDesk.</p>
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
        { id: "ladder", label: "Cleared Rate Ladder" },
        { id: "terms", label: "Issue Terms" },
      ]
    : [
        { id: "ladder", label: "Rate Ladder (16 Ticks)" },
        { id: "terms", label: "Issue Terms" },
      ];

  return (
    <div className="space-y-4">
      {/* Unified Series Switcher + Instrument Header + 4-Column Hairline KPI Strip */}
      <div className="desk-card overflow-hidden">
        <div className="px-5 pt-4 pb-4 space-y-4">
          {/* Compact Inline Series Selector Pills (Synchronous transition — zero contrast flash) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              {offerings.map((off) => {
                const active = off.seriesId === activeOffering.seriesId;
                const offFinalized = off.phase === "Finalized";
                return (
                  <button
                    key={off.seriesId.toString()}
                    type="button"
                    onClick={() => onSelectSeries(off.seriesId)}
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium border transition-none ${
                      active
                        ? "bg-[#0F172A] text-white border-[#0F172A]"
                        : "bg-[#FAF9F6] text-[#334155] border-[#E4E5EA] hover:border-[#94A3B8] hover:text-[#0F172A]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        offFinalized
                          ? active
                            ? "bg-[#34D399]"
                            : "bg-[#065F46]"
                          : active
                          ? "bg-[#FBBF24]"
                          : "bg-[#D97706]"
                      }`}
                    />
                    <span className="font-num">{off.symbol}</span>
                    <span className={active ? "text-[#CBD5E1]" : "text-[#64748B]"}>
                      {offFinalized
                        ? `Settled ${formatBpsPct(off.clearingResults.highRateBps, 2)}`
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
              className="text-xs text-[#64748B] hover:text-[#0F172A] inline-flex items-center gap-1 transition-colors"
            >
              <span>Bond contract</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {/* Instrument Title & Status Pill */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-serif text-[22px] xl:text-[26px] font-semibold text-[#0F172A] leading-tight tracking-tight">
                {activeOffering.name}
              </h1>
              <p className="text-xs text-[#64748B] mt-1">
                Single-price discount note auction · 31 CFR Part 356 rules · Settled in confidential cUSDC
              </p>
            </div>
            {isFinalized ? (
              <span className="badge-verified mt-1 shrink-0">
                <ShieldCheck className="w-3 h-3" />
                Settled · KMS verified
              </span>
            ) : activeOffering.phase === "RevealPending" ? (
              <span className="badge-neutral mt-1 shrink-0">Clearing in progress</span>
            ) : (
              <span className="badge-sealed mt-1 shrink-0">
                <Lock className="w-3 h-3" />
                Bidding open
              </span>
            )}
          </div>
        </div>

        {/* 4-Column Hairline-Divided KPI Strip (OpenEden / Superstate Rhythm) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[#E4E5EA] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E5EA] bg-[#FAF9F6]/60">
          <div className="px-4 py-3.5 min-w-0">
            <div className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">Offering size</div>
            <div className="font-num text-[15px] xl:text-[17px] font-semibold text-[#0F172A] mt-1 whitespace-nowrap">
              {formatUsd(activeOffering.offeringAmount, 0)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 whitespace-nowrap">
              35% max: <span className="font-num">{formatUsd(activeOffering.maxCompetitiveAward, 0)}</span>
            </div>
          </div>

          <div className="px-4 py-3.5 min-w-0">
            <div className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">
              {isFinalized ? "Clearing rate" : "Rate range"}
            </div>
            <div
              className={`font-num text-[15px] xl:text-[17px] font-semibold mt-1 whitespace-nowrap ${
                isFinalized ? "text-[#065F46]" : "text-[#0F172A]"
              }`}
            >
              {isFinalized
                ? formatBpsPct(res.highRateBps, 3)
                : `${formatBpsPct(minRate, 2)}–${formatBpsPct(maxRate, 2)}`}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 whitespace-nowrap">
              {isFinalized
                ? `$${formatPricePer100(res.pricePer100)} / $100`
                : `${activeOffering.termDays}d term · ${activeOffering.tickStepBps} bps step`}
            </div>
          </div>

          <div className="px-4 py-3.5 min-w-0">
            <div className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">
              {isFinalized ? "Bid-to-cover" : "Time remaining"}
            </div>
            <div className="font-num text-[15px] xl:text-[17px] font-semibold text-[#0F172A] mt-1 inline-flex items-center gap-1 whitespace-nowrap">
              {!isFinalized && <Clock className="w-3.5 h-3.5 text-[#92400E] shrink-0" />}
              {isFinalized ? formatBidToCover(res.bidToCoverBps) : remainingLabel}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 whitespace-nowrap">
              {isFinalized
                ? `${formatBpsPct(res.allottedAtHighBps, 2)} allotted at high`
                : `Closes ${formatShortDate(activeOffering.closeTimestamp)}`}
            </div>
          </div>

          <div className="px-4 py-3.5 min-w-0">
            <div className="text-[11px] font-medium text-[#64748B] whitespace-nowrap">Repo facility</div>
            <div className="font-num text-[15px] xl:text-[17px] font-semibold text-[#0F172A] mt-1 whitespace-nowrap">
              {formatBpsPct(activeOffering.repoRateBps, 2)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 whitespace-nowrap">
              {formatBpsPct(activeOffering.repoHaircutBps, 2)} haircut · Act/360
            </div>
          </div>
        </div>
      </div>

      {/* Centerpiece Interactive Visual Anchor Chart (Above the Fold!) */}
      <YieldAndDemandChart
        offering={activeOffering}
        selectedTick={selectedTick}
        onSelectTick={onSelectTick}
      />

      {/* Tabbed Detail Card (Prevents Vertical Stacking Bloat) */}
      <div className="desk-card overflow-hidden">
        <div className="px-5 border-b border-[#E4E5EA] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {detailTabs.map((t) => {
              const active = detailTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`relative py-3 px-3 text-xs font-medium transition-colors ${
                    active
                      ? "text-[#0F172A]"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {t.label}
                  {active && (
                    <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#0F172A]" />
                  )}
                </button>
              );
            })}
          </div>

          {isFinalized && (
            <button
              type="button"
              onClick={() => onOpenRepoForSeries(activeOffering.seriesId)}
              className="text-xs font-medium text-[#065F46] hover:underline inline-flex items-center gap-1 py-2"
            >
              <span>Pledge in Repo</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* DETAIL TAB 1: OFFICIAL SINGLE-PRICE AUCTION RESULTS (Finalized) */}
        {detailTab === "results" && isFinalized && (
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#0F172A]">
              <div className="min-w-0">
                <h3 className="font-serif text-[18px] font-semibold text-[#0F172A] tracking-tight">
                  Official Single-Price Auction Results
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Aggregate demand verified by threshold signatures · Zero individual bids disclosed
                </p>
              </div>
              {activeOffering.seriesId === 1n && (
                <a
                  href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
                  target="_blank"
                  rel="noreferrer"
                  className="badge-verified hover:underline shrink-0 mt-0.5"
                >
                  View proof tx
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E4E5EA]">
              <div>
                <div className="text-xs text-[#64748B]">High rate (stop-out)</div>
                <div className="font-num text-lg font-semibold text-[#065F46] mt-0.5">
                  {formatBpsPct(res.highRateBps, 3)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Price per $100</div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-0.5">
                  {formatPricePer100(res.pricePer100)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Allotted at high</div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-0.5">
                  {formatBpsPct(res.allottedAtHighBps, 2)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Investment rate</div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-0.5">
                  {formatMilliPct(res.investmentRateMilliPct)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E4E5EA] text-xs">
              <div>
                <span className="text-[#64748B] block">Median rate</span>
                <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                  {formatBpsPct(res.medianRateBps, 3)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block">Low rate</span>
                <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                  {formatBpsPct(res.lowRateBps, 3)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block">Bid-to-cover ratio</span>
                <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                  {formatBidToCover(res.bidToCoverBps)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B] block">Individual bids revealed</span>
                <span className="font-num font-semibold text-[#065F46] mt-0.5 block">
                  0
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#CBD5E1] text-[#64748B]">
                    <th className="py-2 text-left font-medium">Tender class</th>
                    <th className="py-2 text-right font-medium">Tendered (par)</th>
                    <th className="py-2 text-right font-medium">Accepted (par)</th>
                  </tr>
                </thead>
                <tbody className="font-num">
                  <tr className="border-b border-[#E4E5EA]">
                    <td className="py-2 font-sans text-[#0F172A]">Competitive</td>
                    <td className="py-2 text-right">{formatUsd(res.clearCompTotal, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(res.acceptedComp, 2)}</td>
                  </tr>
                  <tr className="border-b border-[#E4E5EA]">
                    <td className="py-2 font-sans text-[#0F172A]">Non-competitive</td>
                    <td className="py-2 text-right">{formatUsd(res.clearNonCompTotal, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(res.acceptedNonComp, 2)}</td>
                  </tr>
                  <tr className="bg-[#FAF9F6] font-semibold">
                    <td className="py-2 font-sans text-[#0F172A]">Total</td>
                    <td className="py-2 text-right">{formatUsd(totalTendered, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(totalAccepted, 2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DETAIL TAB 2: CLEAN 16-TICK RATE LADDER (No Repeated Pill Clutter!) */}
        {detailTab === "ladder" && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4E5EA] bg-[#FAF9F6]/70 text-[#64748B]">
                  <th className="py-2 px-5 text-left font-medium">Tick</th>
                  <th className="py-2 px-3 text-right font-medium">Discount rate</th>
                  <th className="py-2 px-3 text-right font-medium">Price / $100</th>
                  <th className="py-2 px-3 text-right font-medium">365d yield</th>
                  <th className="py-2 px-5 text-right font-medium">
                    {isFinalized ? "Cleared demand" : "Order book"}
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
                      ? Math.max(4, Number((bucketVal * 100n) / maxBucketDemand))
                      : 0;

                  return (
                    <tr
                      key={tick}
                      onClick={() => {
                        if (!isFinalized) onSelectTick(tick);
                      }}
                      className={`group border-b border-[#E4E5EA]/80 last:border-b-0 transition-colors ${
                        !isFinalized ? "cursor-pointer" : ""
                      } ${
                        isSelected
                          ? "bg-[#F1F5F9] shadow-[inset_3px_0_0_#0F172A]"
                          : isStopOut
                          ? "bg-[#ECFDF5] border-b-2 border-b-[#065F46] shadow-[inset_3px_0_0_#065F46]"
                          : isWinning
                          ? "bg-[#FAF9F6]"
                          : !isFinalized
                          ? "bg-white hover:bg-[#FAF9F6]"
                          : "bg-white"
                      }`}
                    >
                      <td className="py-2 px-5 font-num text-[#64748B]">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className={
                              isSelected || isStopOut
                                ? "font-semibold text-[#0F172A]"
                                : ""
                            }
                          >
                            {String(tick).padStart(2, "0")}
                          </span>
                          {isStopOut && (
                            <span className="badge-verified py-0 px-2 text-[10px]">
                              Stop-out
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-num font-semibold text-[#0F172A]">
                        {formatBpsPct(m.rateBps, 3)}
                      </td>
                      <td className="py-2 px-3 text-right font-num text-[#334155]">
                        ${formatPricePer100(m.pricePer100)}
                      </td>
                      <td className="py-2 px-3 text-right font-num text-[#64748B]">
                        {formatMilliPct(m.investmentRateMilliPct)}
                      </td>
                      <td className="py-2 px-5 text-right">
                        {isFinalized ? (
                          <div className="inline-flex items-center justify-end gap-3 w-full max-w-[200px] ml-auto">
                            <div className="hidden sm:block flex-1 h-1.5 rounded-full bg-[#E4E5EA]/70 overflow-hidden">
                              {pctBar > 0 && (
                                <div
                                  className={`h-full rounded-full ${
                                    isWinning ? "bg-[#065F46]" : "bg-[#94A3B8]"
                                  }`}
                                  style={{ width: `${pctBar}%` }}
                                />
                              )}
                            </div>
                            <span
                              className={`font-num text-xs min-w-[78px] text-right ${
                                bucketVal > 0n
                                  ? "text-[#0F172A] font-semibold"
                                  : "text-[#94A3B8]"
                              }`}
                            >
                              {bucketVal > 0n ? formatUsd(bucketVal, 0) : "—"}
                            </span>
                          </div>
                        ) : isSelected ? (
                          <span className="inline-flex items-center rounded-full bg-[#0F172A] text-white text-[10px] font-medium px-2.5 py-0.5">
                            Selected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                            <span className="hidden sm:inline group-hover:hidden">
                              Sealed
                            </span>
                            <span className="hidden sm:group-hover:inline text-[#0F172A] font-medium">
                              Select rate →
                            </span>
                            <Lock className="w-3 h-3 text-[#CBD5E1] group-hover:hidden" />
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

        {/* DETAIL TAB 3: ISSUE TERMS */}
        {detailTab === "terms" && (
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
            {[
              ["Instrument symbol", activeOffering.symbol, true],
              ["Tenor", `${activeOffering.termDays} days`, true],
              ["Offering amount", formatUsd(activeOffering.offeringAmount, 2), true],
              [
                "Max competitive award (35%)",
                formatUsd(activeOffering.maxCompetitiveAward, 2),
                true,
              ],
              [
                "Non-competitive cap / bidder",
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
              ["Settlement currency", "cUSDCMock (official Zama ERC-7984)", false],
              [
                "Bond token contract",
                formatAddress(activeOffering.bondToken),
                true,
              ],
              [
                "Designated auditor",
                formatAddress(activeOffering.auditor),
                true,
              ],
              [
                "Overnight repo haircut",
                formatBpsPct(activeOffering.repoHaircutBps, 2),
                true,
              ],
              [
                "Overnight repo rate (Act/360)",
                formatBpsPct(activeOffering.repoRateBps, 2),
                true,
              ],
            ].map(([label, value, isMono]) => (
              <div
                key={label as string}
                className="flex items-center justify-between gap-3 py-2 border-b border-[#E4E5EA]"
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
            <div className="sm:col-span-2 pt-2 flex flex-wrap items-center gap-4 text-xs">
              <a
                href={bscScanAddress(activeOffering.bondToken)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#065F46] font-medium hover:underline"
              >
                View bond token on BscScan
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#475569] hover:text-[#0F172A] hover:underline"
              >
                View cUSDCMock wrapper
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
