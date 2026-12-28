import { ExternalLink, Lock, ShieldCheck } from "lucide-react";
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
  isLoading: boolean;
}

export function YieldLadderAndResults({
  offerings,
  activeOffering,
  selectedTick,
  onSelectSeries,
  onSelectTick,
  isLoading,
}: YieldLadderAndResultsProps) {
  if (isLoading && offerings.length === 0) {
    return (
      <div className="desk-card p-8 text-center">
        <p className="font-mono text-xs text-[#475569] uppercase tracking-wider">
          Loading live offerings from BSC Testnet (Chain 97)...
        </p>
      </div>
    );
  }

  if (!activeOffering) {
    return (
      <div className="desk-card p-8 text-center">
        <p className="font-mono text-xs text-[#475569]">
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
  const maxRate = activeOffering.baseRateBps + (NUM_TICKS - 1) * activeOffering.tickStepBps;
  const totalTendered = res.clearNonCompTotal + res.clearCompTotal;
  const totalAccepted = res.acceptedNonComp + res.acceptedComp;

  return (
    <div className="space-y-4">
      {/* Series Switcher */}
      <div className="desk-card p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#475569]">
            Live On-Chain Offerings ({offerings.length} Series)
          </span>
          <a
            href={bscScanAddress(activeOffering.bondToken)}
            target="_blank"
            rel="noreferrer"
            className="text-[10px] font-mono text-[#475569] hover:text-[#0F172A] inline-flex items-center gap-1"
          >
            cBOND {formatAddress(activeOffering.bondToken)}
            <ExternalLink className="w-2.5 h-2.5" />
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          {offerings.map((off) => {
            const active = off.seriesId === activeOffering.seriesId;
            return (
              <button
                key={off.seriesId.toString()}
                type="button"
                onClick={() => onSelectSeries(off.seriesId)}
                className={`px-3 py-2 text-left border transition-colors min-w-[190px] ${
                  active
                    ? "bg-[#0F172A] text-white border-[#0F172A]"
                    : "bg-[#FAF9F6] text-[#0F172A] border-[#E2E4E9] hover:border-[#94A3B8]"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs font-semibold">
                    #{off.seriesId.toString()} · {off.symbol}
                  </span>
                  <span
                    className={
                      off.phase === "Finalized"
                        ? "badge-verified"
                        : off.phase === "Open"
                        ? "badge-sealed"
                        : "badge-neutral"
                    }
                  >
                    {off.phase}
                  </span>
                </div>
                <div
                  className={`font-num text-[11px] mt-1 ${
                    active ? "text-[#CBD5E1]" : "text-[#475569]"
                  }`}
                >
                  {formatUsd(off.offeringAmount, 0)} · {off.termDays}d ·{" "}
                  {formatBpsPct(off.baseRateBps, 2)}–{formatBpsPct(off.baseRateBps + 15 * off.tickStepBps, 2)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Offering Term Sheet Header */}
      <div className="desk-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E2E4E9]">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#475569]">
              31 CFR Part 356 Single-Price Discount Note
            </div>
            <h2 className="font-serif text-xl font-semibold text-[#0F172A] mt-0.5">
              {activeOffering.name}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {isFinalized ? (
              <span className="badge-verified">
                <ShieldCheck className="w-3 h-3" />
                KMS Verified · Finalized
              </span>
            ) : activeOffering.phase === "RevealPending" ? (
              <span className="badge-neutral">Reveal Pending · KMS</span>
            ) : (
              <span className="badge-sealed">
                <Lock className="w-3 h-3" />
                FHE Sealed · Bidding Open
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 gap-x-4 pt-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Offering Amount
            </div>
            <div className="font-num text-sm font-semibold text-[#0F172A] mt-0.5">
              {formatUsd(activeOffering.offeringAmount, 2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              35% Max Award Cap
            </div>
            <div className="font-num text-sm font-semibold text-[#0F172A] mt-0.5">
              {formatUsd(activeOffering.maxCompetitiveAward, 2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Non-Comp Cap / Bidder
            </div>
            <div className="font-num text-sm font-semibold text-[#0F172A] mt-0.5">
              {formatUsd(activeOffering.nonCompCapPerUser, 2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Yield Grid (16 Ticks)
            </div>
            <div className="font-num text-sm font-semibold text-[#0F172A] mt-0.5">
              {formatBpsPct(minRate, 2)}–{formatBpsPct(maxRate, 2)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Close Timestamp
            </div>
            <div className="font-num text-[11px] text-[#0F172A] mt-0.5">
              {formatUtcDate(activeOffering.closeTimestamp)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Maturity ({activeOffering.termDays}d)
            </div>
            <div className="font-num text-[11px] text-[#0F172A] mt-0.5">
              {formatUtcDate(activeOffering.maturityTimestamp)}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              GMRA Repo Terms
            </div>
            <div className="font-num text-[11px] text-[#0F172A] mt-0.5">
              {formatBpsPct(activeOffering.repoHaircutBps, 2)} HC ·{" "}
              {formatBpsPct(activeOffering.repoRateBps, 2)} Act/360
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#475569]">
              Compliance Auditor
            </div>
            <div className="font-num text-[11px] text-[#0F172A] mt-0.5">
              {formatAddress(activeOffering.auditor)}
            </div>
          </div>
        </div>
      </div>

      {/* Official US Treasury-Style Results Press Release when Finalized */}
      {isFinalized && (
        <article className="desk-card border-[#0F172A] border p-5 bg-white">
          <div className="border-b-2 border-[#0F172A] pb-3 mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#475569]">
                Cedula Fixed-Income Issuance Desk · BNB Smart Chain Testnet
              </div>
              <h3 className="font-serif text-lg font-semibold text-[#0F172A] mt-0.5 tracking-tight">
                OFFICIAL SINGLE-PRICE AUCTION RESULTS
              </h3>
              <div className="font-mono text-[11px] text-[#065F46] mt-0.5">
                KMS Threshold Signature Verified (`FHE.checkSignatures`) · 0 Individual Bids Revealed
              </div>
            </div>
            {activeOffering.seriesId === 1n && (
              <a
                href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
                target="_blank"
                rel="noreferrer"
                className="badge-verified hover:underline"
              >
                KMS Proof Tx
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-[#E2E4E9]">
            <div>
              <div className="font-mono text-[10px] uppercase text-[#475569]">
                High Rate (Stop-Out)
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatBpsPct(res.highRateBps, 3)}
              </div>
              <div className="font-num text-[10px] text-[#475569]">
                Tick #{res.stopOutTick}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#475569]">
                Price per $100
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatPricePer100(res.pricePer100)}
              </div>
              <div className="font-num text-[10px] text-[#475569]">
                Disc. {formatUsd(res.discountPer100, 6)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#475569]">
                Allotted at High
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatBpsPct(res.allottedAtHighBps, 2)}
              </div>
              <div className="font-num text-[10px] text-[#475569]">
                31 CFR § 356.20(a)(2)
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase text-[#475569]">
                Investment Rate
              </div>
              <div className="font-num text-xl font-semibold text-[#0F172A] mt-0.5">
                {formatMilliPct(res.investmentRateMilliPct)}
              </div>
              <div className="font-num text-[10px] text-[#475569]">
                Actual/365 BEY
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-b border-[#E2E4E9] text-xs">
            <div>
              <span className="font-mono text-[10px] uppercase text-[#475569] block">
                Median Rate
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBpsPct(res.medianRateBps, 3)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#475569] block">
                Low Rate
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBpsPct(res.lowRateBps, 3)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#475569] block">
                Bid-to-Cover Ratio
              </span>
              <span className="font-num font-semibold text-[#0F172A]">
                {formatBidToCover(res.bidToCoverBps)}
              </span>
            </div>
            <div>
              <span className="font-mono text-[10px] uppercase text-[#475569] block">
                Individual Bids
              </span>
              <span className="font-num font-semibold text-[#92400E]">
                [0 REVEALED]
              </span>
            </div>
          </div>

          <div className="mt-4">
            <div className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#475569] mb-2">
              Amounts Tendered and Accepted (Aggregate KMS Public Proof Only)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-y border-[#CBD5E1] text-[10px] font-mono uppercase text-[#475569]">
                    <th className="py-1.5 text-left font-medium">Tender Class</th>
                    <th className="py-1.5 text-right font-medium">Tendered (cUSD Par)</th>
                    <th className="py-1.5 text-right font-medium">Accepted (cUSD Par)</th>
                  </tr>
                </thead>
                <tbody className="font-num">
                  <tr className="border-b border-[#E2E4E9]">
                    <td className="py-1.5 font-sans text-[#0F172A]">Competitive</td>
                    <td className="py-1.5 text-right">{formatUsd(res.clearCompTotal, 2)}</td>
                    <td className="py-1.5 text-right">{formatUsd(res.acceptedComp, 2)}</td>
                  </tr>
                  <tr className="border-b border-[#E2E4E9]">
                    <td className="py-1.5 font-sans text-[#0F172A]">Noncompetitive</td>
                    <td className="py-1.5 text-right">{formatUsd(res.clearNonCompTotal, 2)}</td>
                    <td className="py-1.5 text-right">{formatUsd(res.acceptedNonComp, 2)}</td>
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

          <div className="mt-3 pt-2.5 border-t border-[#E2E4E9] flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-[#475569]">
            <span>Settlement: cUSDCMock ({formatAddress(CONTRACTS.officialCUSDCMock)})</span>
            <span>Bond: {activeOffering.symbol} ({formatAddress(activeOffering.bondToken)})</span>
            <span>Rule: 31 CFR Part 356 · 35% Cap</span>
          </div>
        </article>
      )}

      {/* 16-Tick Institutional Yield Ladder */}
      <div className="desk-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E4E9] flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0F172A]">
              16-Tick Yield Ladder ({activeOffering.tickStepBps} bps Increment)
            </h3>
            <p className="text-[11px] text-[#475569]">
              {isFinalized
                ? "Verified KMS aggregate bucket totals. Stop-out line marks clearing cut-off."
                : "Click any yield row to pre-fill the Competitive Tender execution ticket."}
            </p>
          </div>
          <span className={isFinalized ? "badge-verified" : "badge-sealed"}>
            {isFinalized ? "Aggregate Cleared" : `Non-Comp: ${formatHandle(activeOffering.nonCompHandle)}`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#E2E4E9] bg-white text-[10px] font-mono uppercase text-[#475569]">
                <th className="py-2 px-3 text-left font-medium">Tick</th>
                <th className="py-2 px-3 text-right font-medium">Discount Rate</th>
                <th className="py-2 px-3 text-right font-medium">Price / $100</th>
                <th className="py-2 px-3 text-right font-medium">365d Inv. Rate</th>
                <th className="py-2 px-3 text-right font-medium">
                  {isFinalized ? "KMS Aggregate Demand" : "On-Chain Ciphertext State"}
                </th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: NUM_TICKS }, (_, tick) => {
                const rateBps = activeOffering.baseRateBps + tick * activeOffering.tickStepBps;
                const m = computeTickMetrics(rateBps, activeOffering.termDays);
                const handle = activeOffering.bucketHandles[tick];
                const isSelected = !isFinalized && selectedTick === tick;
                const isStopOut = isFinalized && tick === res.stopOutTick;
                const isWinning = isFinalized && res.acceptedComp > 0n && tick <= res.stopOutTick;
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
                    className={`border-b border-[#E2E4E9] last:border-b-0 transition-colors ${
                      !isFinalized ? "cursor-pointer hover:bg-[#FAF9F6]" : ""
                    } ${
                      isSelected
                        ? "bg-[#EFF6FF] outline outline-1 -outline-offset-1 outline-[#0F172A]"
                        : isStopOut
                        ? "bg-[#ECFDF5] border-b-2 border-b-[#065F46]"
                        : isWinning
                        ? "bg-[#F8FAFC]"
                        : "bg-white"
                    }`}
                  >
                    <td className="py-2 px-3 font-num text-[#475569]">
                      <span className="inline-flex items-center gap-1.5">
                        {String(tick).padStart(2, "0")}
                        {isStopOut && (
                          <span className="badge-verified">Stop-Out</span>
                        )}
                        {isSelected && (
                          <span className="bg-[#0F172A] text-white font-mono text-[9px] px-1 py-0.5 uppercase">
                            Sel
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-num font-semibold text-[#0F172A]">
                      {formatBpsPct(m.rateBps, 3)}
                    </td>
                    <td className="py-2 px-3 text-right font-num text-[#0F172A]">
                      {formatPricePer100(m.pricePer100)}
                    </td>
                    <td className="py-2 px-3 text-right font-num text-[#475569]">
                      {formatMilliPct(m.investmentRateMilliPct)}
                    </td>
                    <td className="py-2 px-3 text-right">
                      {isFinalized ? (
                        <div className="flex items-center justify-end gap-2">
                          <div className="hidden sm:block w-24 h-2 bg-[#E2E4E9] overflow-hidden">
                            {pctBar > 0 && (
                              <div
                                className={`h-full ${
                                  isWinning ? "bg-[#065F46]" : "bg-[#94A3B8]"
                                }`}
                                style={{ width: `${pctBar}%` }}
                              />
                            )}
                          </div>
                          <span
                            className={`font-num text-xs min-w-[96px] text-right ${
                              bucketVal > 0n
                                ? "text-[#0F172A] font-semibold"
                                : "text-[#94A3B8]"
                            }`}
                          >
                            {bucketVal > 0n ? formatUsd(bucketVal, 0) : "$0"}
                          </span>
                        </div>
                      ) : (
                        <span className="badge-sealed">
                          <Lock className="w-2.5 h-2.5" />
                          {isZeroHandle(handle)
                            ? "SEALED · euint64 (init 0)"
                            : `SEALED · ${formatHandle(handle)}`}
                        </span>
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
