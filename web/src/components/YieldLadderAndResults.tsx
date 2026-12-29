import { useMemo } from "react";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Landmark,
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
  formatHandle,
  formatMilliPct,
  formatPricePer100,
  formatUsd,
  formatUtcDate,
  isZeroHandle,
  NUM_TICKS,
} from "../lib/treasuryMath.ts";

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
  if (diff <= 0) return "Window Closed";
  const days = Math.floor(diff / 86_400);
  const hours = Math.floor((diff % 86_400) / 3_600);
  const mins = Math.floor((diff % 3_600) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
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
  const remainingLabel = useMemo(
    () => (activeOffering ? formatRemainingWindow(activeOffering.closeTimestamp) : "—"),
    [activeOffering]
  );

  if (isLoading && offerings.length === 0) {
    return (
      <div className="desk-card p-10 text-center space-y-2">
        <div className="h-2 w-32 bg-[#E4E5EA] rounded mx-auto animate-pulse" />
        <p className="font-mono text-xs text-[#64748B] uppercase tracking-wider">
          Loading live offerings from BSC Testnet (Chain 97)...
        </p>
      </div>
    );
  }

  if (!activeOffering) {
    return (
      <div className="desk-card p-10 text-center">
        <p className="font-mono text-xs text-[#64748B]">
          No offerings found on CedulaDesk.
        </p>
      </div>
    );
  }

  const isFinalized = activeOffering.phase === "Finalized";
  const res = activeOffering.clearingResults;
  const maxBucketDemand = isFinalized
    ? res.clearBuckets.reduce((m, b) => (b > m ? b : m), 1n)
    : 1n;
  const minRate = activeOffering.baseRateBps;
  const maxRate =
    activeOffering.baseRateBps + (NUM_TICKS - 1) * activeOffering.tickStepBps;
  const totalTendered = res.clearNonCompTotal + res.clearCompTotal;
  const totalAccepted = res.acceptedNonComp + res.acceptedComp;

  return (
    <div className="space-y-4">
      {/* Series Selector Cards (Term Finance / Morpho Market Strip) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-[11px] font-mono uppercase tracking-[0.07em] text-[#64748B]">
            On-Chain Issuance Series ({offerings.length})
          </span>
          <a
            href={bscScanAddress(activeOffering.bondToken)}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-mono text-[#64748B] hover:text-[#0F172A] inline-flex items-center gap-1 transition-colors"
          >
            cBOND {formatAddress(activeOffering.bondToken)}
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {offerings.map((off) => {
            const active = off.seriesId === activeOffering.seriesId;
            const offFinalized = off.phase === "Finalized";
            const gridEnd = off.baseRateBps + 15 * off.tickStepBps;
            return (
              <button
                key={off.seriesId.toString()}
                type="button"
                onClick={() => onSelectSeries(off.seriesId)}
                className={`group rounded-[6px] px-4 py-3 text-left border transition-all ${
                  active
                    ? "bg-[#0F172A] text-white border-[#0F172A] shadow-sm"
                    : "bg-white text-[#0F172A] border-[#E4E5EA] hover:border-[#94A3B8]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-mono text-[10px] px-1.5 py-0.5 rounded-[3px] ${
                        active
                          ? "bg-white/15 text-white"
                          : "bg-[#F1F5F9] text-[#475569]"
                      }`}
                    >
                      #{off.seriesId.toString()}
                    </span>
                    <span className="font-mono text-xs font-semibold truncate">
                      {off.symbol}
                    </span>
                  </div>
                  <span
                    className={
                      offFinalized
                        ? "badge-verified"
                        : off.phase === "Open"
                        ? "badge-sealed"
                        : "badge-neutral"
                    }
                  >
                    {off.phase}
                  </span>
                </div>

                <div className="mt-2.5 flex items-baseline justify-between gap-3">
                  <div
                    className={`font-num text-sm font-semibold ${
                      active ? "text-white" : "text-[#0F172A]"
                    }`}
                  >
                    {offFinalized
                      ? `${formatBpsPct(off.clearingResults.highRateBps, 3)} Cleared`
                      : `${formatBpsPct(off.baseRateBps, 2)}–${formatBpsPct(gridEnd, 2)}`}
                  </div>
                  <div
                    className={`font-num text-[11px] ${
                      active ? "text-[#CBD5E1]" : "text-[#64748B]"
                    }`}
                  >
                    {formatUsd(off.offeringAmount, 0)} · {off.termDays}d
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2-Tier Offering Hero Card */}
      <div className="desk-card overflow-hidden">
        <div className="p-5 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#64748B]">
                31 CFR Part 356 · Single-Price Discount Note
              </div>
              <h2 className="font-serif text-[22px] font-semibold text-[#0F172A] mt-1 leading-snug">
                {activeOffering.name}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isFinalized ? (
                <span className="badge-verified py-1 px-2">
                  <ShieldCheck className="w-3 h-3" />
                  KMS Verified · Finalized
                </span>
              ) : activeOffering.phase === "RevealPending" ? (
                <span className="badge-neutral py-1 px-2">Reveal Pending · KMS</span>
              ) : (
                <span className="badge-sealed py-1 px-2">
                  <Lock className="w-3 h-3" />
                  FHE Sealed · Bidding Open
                </span>
              )}
            </div>
          </div>

          {/* Primary KPI Strip (4 Headline Numbers) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5 pt-4 border-t border-[#E4E5EA]">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                Offering Par Size
              </div>
              <div className="font-num text-lg font-semibold text-[#0F172A] mt-1">
                {formatUsd(activeOffering.offeringAmount, 0)}
              </div>
              <div className="font-num text-[11px] text-[#64748B] mt-0.5">
                35% Cap: {formatUsd(activeOffering.maxCompetitiveAward, 0)}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                {isFinalized ? "Stop-Out Rate" : "Yield Grid (16 Ticks)"}
              </div>
              <div
                className={`font-num text-lg font-semibold mt-1 ${
                  isFinalized ? "text-[#065F46]" : "text-[#0F172A]"
                }`}
              >
                {isFinalized
                  ? formatBpsPct(res.highRateBps, 3)
                  : `${formatBpsPct(minRate, 2)}–${formatBpsPct(maxRate, 2)}`}
              </div>
              <div className="font-num text-[11px] text-[#64748B] mt-0.5">
                {isFinalized
                  ? `${formatMilliPct(res.investmentRateMilliPct)} BEY · Tick #${res.stopOutTick}`
                  : `${activeOffering.tickStepBps} bps step · ${activeOffering.termDays}d term`}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                {isFinalized ? "Auction Closed" : "Bidding Window"}
              </div>
              <div className="font-num text-lg font-semibold text-[#0F172A] mt-1 inline-flex items-center gap-1.5">
                {!isFinalized && <Clock className="w-3.5 h-3.5 text-[#92400E]" />}
                {isFinalized ? "Settled" : remainingLabel}
              </div>
              <div className="font-num text-[11px] text-[#64748B] mt-0.5">
                {formatUtcDate(activeOffering.closeTimestamp)}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                GMRA Repo Rate
              </div>
              <div className="font-num text-lg font-semibold text-[#0F172A] mt-1">
                {formatBpsPct(activeOffering.repoRateBps, 2)}
              </div>
              <div className="font-num text-[11px] text-[#64748B] mt-0.5">
                {formatBpsPct(activeOffering.repoHaircutBps, 2)} Haircut · Act/360
              </div>
            </div>
          </div>
        </div>

        {/* Quiet Secondary Metadata Footer */}
        <div className="bg-[#FAF9F6] border-t border-[#E4E5EA] px-5 py-2.5 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 text-[11px] font-mono text-[#64748B]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              Non-Comp Cap:{" "}
              <strong className="font-medium text-[#334155]">
                {formatUsd(activeOffering.nonCompCapPerUser, 0)}
              </strong>
            </span>
            <span>
              Maturity ({activeOffering.termDays}d):{" "}
              <strong className="font-medium text-[#334155]">
                {formatUtcDate(activeOffering.maturityTimestamp)}
              </strong>
            </span>
            <span>
              Auditor:{" "}
              <strong className="font-medium text-[#334155]">
                {formatAddress(activeOffering.auditor)}
              </strong>
            </span>
          </div>

          {isFinalized && (
            <button
              type="button"
              onClick={() => onOpenRepoForSeries(activeOffering.seriesId)}
              className="inline-flex items-center gap-1 text-[#065F46] font-medium hover:underline"
            >
              <Landmark className="w-3 h-3" />
              Pledge in Overnight Repo
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Official US Treasury-Style Results Press Release when Finalized */}
      {isFinalized && (
        <article className="desk-card border-[#0F172A] border-t-2 p-5 bg-white">
          <div className="border-b border-[#0F172A] pb-3.5 mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#64748B]">
                Cedula Fixed-Income Issuance Desk · BNB Smart Chain Testnet
              </div>
              <h3 className="font-serif text-[19px] font-semibold text-[#0F172A] mt-0.5 tracking-tight">
                OFFICIAL SINGLE-PRICE AUCTION RESULTS
              </h3>
              <div className="font-mono text-[11px] text-[#065F46] mt-0.5">
                KMS Threshold Signature Verified (FHE.checkSignatures) · 0 Individual Bids Revealed
              </div>
            </div>
            {activeOffering.seriesId === 1n && (
              <a
                href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
                target="_blank"
                rel="noreferrer"
                className="badge-verified hover:underline py-1 px-2"
              >
                KMS Proof Tx
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E4E5EA]">
            <div>
              <div className="font-mono text-[10px] uppercase text-[#64748B]">
                High Rate (Stop-Out)
              </div>
              <div className="font-num text-xl font-semibold text-[#065F46] mt-0.5">
                {formatBpsPct(res.highRateBps, 3)}
              </div>
              <div className="font-num text-[10px] text-[#64748B]">
                Tick #{res.stopOutTick}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#64748B]">
                Price per $100
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatPricePer100(res.pricePer100)}
              </div>
              <div className="font-num text-[10px] text-[#64748B]">
                Disc. {formatUsd(res.discountPer100, 6)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#64748B]">
                Allotted at High
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatBpsPct(res.allottedAtHighBps, 2)}
              </div>
              <div className="font-num text-[10px] text-[#64748B]">
                31 CFR § 356.20(a)(2)
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#64748B]">
                Investment Rate
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatMilliPct(res.investmentRateMilliPct)}
              </div>
              <div className="font-num text-[10px] text-[#64748B]">
                Actual/365 BEY
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-b border-[#E4E5EA] text-xs">
            <div>
              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                Median Rate
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBpsPct(res.medianRateBps, 3)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                Low Rate
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBpsPct(res.lowRateBps, 3)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                Bid-to-Cover Ratio
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBidToCover(res.bidToCoverBps)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                Individual Bids
              </span>
              <span className="font-num font-semibold text-[#92400E]">
                [0 REVEALED]
              </span>
            </div>
          </div>

          <div className="mt-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#64748B] mb-2">
              Amounts Tendered and Accepted (Aggregate KMS Public Proof Only)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-[#CBD5E1] text-[10px] font-mono uppercase text-[#64748B]">
                    <th className="py-1.5 text-left font-medium">Tender Class</th>
                    <th className="py-1.5 text-right font-medium">Tendered (cUSD Par)</th>
                    <th className="py-1.5 text-right font-medium">Accepted (cUSD Par)</th>
                  </tr>
                </thead>
                <tbody className="font-num">
                  <tr className="border-b border-[#E4E5EA]">
                    <td className="py-2 font-sans text-[#0F172A]">Competitive</td>
                    <td className="py-2 text-right">{formatUsd(res.clearCompTotal, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(res.acceptedComp, 2)}</td>
                  </tr>
                  <tr className="border-b border-[#E4E5EA]">
                    <td className="py-2 font-sans text-[#0F172A]">Noncompetitive</td>
                    <td className="py-2 text-right">{formatUsd(res.clearNonCompTotal, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(res.acceptedNonComp, 2)}</td>
                  </tr>
                  <tr className="bg-[#FAF9F6] font-semibold">
                    <td className="py-2 font-sans text-[#0F172A]">TOTAL</td>
                    <td className="py-2 text-right">{formatUsd(totalTendered, 2)}</td>
                    <td className="py-2 text-right">{formatUsd(totalAccepted, 2)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="mt-3.5 pt-2.5 border-t border-[#E4E5EA] flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[#64748B]">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>Settlement: cUSDCMock ({formatAddress(CONTRACTS.officialCUSDCMock)})</span>
              <span>Bond: {activeOffering.symbol} ({formatAddress(activeOffering.bondToken)})</span>
              <span>31 CFR Part 356 · 35% Cap</span>
            </div>
          </div>
        </article>
      )}

      {/* 16-Tick Institutional Yield Ladder */}
      <div className="desk-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E5EA] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0F172A]">
              16-Tick Yield Ladder ({activeOffering.tickStepBps} bps Increment)
            </h3>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {isFinalized
                ? "Verified KMS aggregate bucket totals. Emerald divider marks single-price stop-out cut-off."
                : "Select any yield tick to pre-fill the Competitive Tender execution ticket."}
            </p>
          </div>
          <span className={isFinalized ? "badge-verified" : "badge-sealed"}>
            {isFinalized
              ? `Non-Comp Accepted: ${formatUsd(res.acceptedNonComp, 0)}`
              : `Non-Comp Pool: ${formatHandle(activeOffering.nonCompHandle)}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E4E5EA] bg-white text-[10px] font-mono uppercase tracking-[0.05em] text-[#64748B]">
                <th className="py-2.5 px-4 text-left font-medium">Tick</th>
                <th className="py-2.5 px-3 text-right font-medium">Discount Rate</th>
                <th className="py-2.5 px-3 text-right font-medium">Price / $100</th>
                <th className="py-2.5 px-3 text-right font-medium">365d BEY</th>
                <th className="py-2.5 px-4 text-right font-medium">
                  {isFinalized ? "KMS Aggregate Demand" : "On-Chain Ciphertext State"}
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: NUM_TICKS }, (_, tick) => {
                const rateBps =
                  activeOffering.baseRateBps + tick * activeOffering.tickStepBps;
                const m = computeTickMetrics(rateBps, activeOffering.termDays);
                const handle = activeOffering.bucketHandles[tick];
                const isSelected = !isFinalized && selectedTick === tick;
                const isStopOut = isFinalized && tick === res.stopOutTick;
                const isWinning =
                  isFinalized && res.acceptedComp > 0n && tick <= res.stopOutTick;
                const bucketVal = isFinalized ? res.clearBuckets[tick] ?? 0n : 0n;
                const pctBar =
                  isFinalized && bucketVal > 0n
                    ? Math.max(5, Number((bucketVal * 100n) / maxBucketDemand))
                    : 0;

                return (
                  <tr
                    key={tick}
                    onClick={() => {
                      if (!isFinalized) onSelectTick(tick);
                    }}
                    className={`group border-b border-[#E4E5EA] last:border-b-0 transition-colors ${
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
                    <td className="py-2 px-4 font-num text-[#64748B]">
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
                          <span className="badge-verified">Stop-Out</span>
                        )}
                        {isSelected && (
                          <span className="rounded-[2px] bg-[#0F172A] text-white font-mono text-[9px] px-1.5 py-0.5 uppercase tracking-wider">
                            Selected
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-num font-semibold text-[#0F172A]">
                      {formatBpsPct(m.rateBps, 3)}
                    </td>
                    <td className="py-2 px-3 text-right font-num text-[#334155]">
                      {formatPricePer100(m.pricePer100)}
                    </td>
                    <td className="py-2 px-3 text-right font-num text-[#64748B]">
                      {formatMilliPct(m.investmentRateMilliPct)}
                    </td>
                    <td className="py-2 px-4 text-right">
                      {isFinalized ? (
                        <div className="relative inline-flex items-center justify-end gap-3 w-full max-w-[230px] ml-auto">
                          <div className="hidden sm:block flex-1 h-2 rounded-[2px] bg-[#E4E5EA]/70 overflow-hidden">
                            {pctBar > 0 && (
                              <div
                                className={`h-full rounded-[2px] ${
                                  isWinning ? "bg-[#065F46]" : "bg-[#94A3B8]"
                                }`}
                                style={{ width: `${pctBar}%` }}
                              />
                            )}
                          </div>
                          <span
                            className={`font-num text-xs min-w-[88px] text-right ${
                              bucketVal > 0n
                                ? "text-[#0F172A] font-semibold"
                                : "text-[#94A3B8]"
                            }`}
                          >
                            {bucketVal > 0n ? formatUsd(bucketVal, 0) : "$0"}
                          </span>
                        </div>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-2">
                          {!isSelected && (
                            <span className="hidden sm:inline font-mono text-[10px] text-[#64748B] opacity-0 group-hover:opacity-100 transition-opacity">
                              Bid here
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-0.5 font-mono text-[10px] ${
                              !isZeroHandle(handle)
                                ? "bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]"
                                : "bg-[#FAF9F6] border-[#E4E5EA] text-[#64748B]"
                            }`}
                          >
                            <Lock className="w-2.5 h-2.5 shrink-0" />
                            {isZeroHandle(handle)
                              ? "SEALED · euint64"
                              : `SEALED · ${formatHandle(handle)}`}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
