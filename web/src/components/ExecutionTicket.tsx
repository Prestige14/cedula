import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  KeyRound,
  Landmark,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wallet,
} from "lucide-react";
import { useEncrypt, useZamaSDK } from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import type { OfferingView, UserSeriesState } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { CEDULA_DESK_ABI } from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanTx,
  CONTRACTS,
  USD_UNIT,
} from "../lib/contracts.ts";
import {
  computeEstimatedCashCost,
  computeTickMetrics,
  formatBpsPct,
  formatMilliPct,
  formatPricePer100,
  formatUsd,
  formatUtcDate,
  isZeroHandle,
  lookupClearBigInt,
  NUM_TICKS,
  parseUsdInput,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

type BidMode = "competitive" | "noncomp";

interface ExecutionTicketProps {
  activeOffering?: OfferingView;
  deskOwner?: Address;
  seriesState?: UserSeriesState | null;
  selectedTick: number;
  readiness: DeskReadinessController;
  onSelectTick: (tick: number) => void;
  onRefresh: () => void;
  onOpenRepoForSeries: (seriesId: bigint) => void;
}

export function ExecutionTicket({
  activeOffering,
  deskOwner,
  seriesState,
  selectedTick,
  readiness,
  onSelectTick,
  onRefresh,
  onOpenRepoForSeries,
}: ExecutionTicketProps) {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
  const sdk = useZamaSDK();
  const encryptMutation = useEncrypt();

  const isOwner = Boolean(
    readiness.address &&
      deskOwner &&
      readiness.address.toLowerCase() === deskOwner.toLowerCase()
  );

  const [bidMode, setBidMode] = useState<BidMode>("competitive");
  const [compAmountStr, setCompAmountStr] = useState("100000");
  const [nonCompAmountStr, setNonCompAmountStr] = useState("50000");
  const [showSpecs, setShowSpecs] = useState(false);
  const [showAdminClose, setShowAdminClose] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  const [decryptedReceipt, setDecryptedReceipt] = useState<{
    wonPar: bigint;
    refund: bigint;
  } | null>(null);

  useEffect(() => {
    setDecryptedReceipt(null);
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
    setShowAdminClose(false);
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  if (!activeOffering) {
    return (
      <div className="desk-card p-6 text-center text-xs text-[#64748B]">
        Select an offering to open the order ticket.
      </div>
    );
  }

  const isOpen = activeOffering.phase === "Open";
  const isRevealPending = activeOffering.phase === "RevealPending";
  const isFinalized = activeOffering.phase === "Finalized";
  const res = activeOffering.clearingResults;

  const tickRateBps =
    activeOffering.baseRateBps + selectedTick * activeOffering.tickStepBps;
  const tickMetrics = computeTickMetrics(tickRateBps, activeOffering.termDays);
  const compParParsed = parseUsdInput(compAmountStr);
  const nonCompParParsed = parseUsdInput(nonCompAmountStr);

  const compSharePct =
    compParParsed && activeOffering.offeringAmount > 0n
      ? (Number(compParParsed) * 100) / Number(activeOffering.offeringAmount)
      : 0;
  const exceedsStatutoryCap =
    compParParsed !== null && compParParsed > activeOffering.maxCompetitiveAward;
  const effectiveCompPar =
    compParParsed !== null
      ? exceedsStatutoryCap
        ? activeOffering.maxCompetitiveAward
        : compParParsed
      : null;

  const nowSec = BigInt(Math.floor(Date.now() / 1000));
  const canRequestReveal =
    isOpen && (nowSec >= activeOffering.closeTimestamp || isOwner);

  async function handleSubmitCompetitive() {
    if (
      !readiness.address ||
      !walletClient ||
      !publicClient ||
      !compParParsed ||
      compParParsed <= 0n
    ) {
      return;
    }
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(
        `Encrypting sealed bid (${formatBpsPct(tickRateBps, 3)} · ${formatUsd(compParParsed, 0)})...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [
          { value: BigInt(selectedTick), type: "euint8" },
          { value: compParParsed, type: "euint64" },
        ],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting sealed tender on BNB Smart Chain Testnet...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "submitCompetitiveTender",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.encryptedValues[1] as Hex,
          enc.inputProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Sealed competitive tender submitted on-chain.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Competitive tender failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitNonComp() {
    if (
      !readiness.address ||
      !walletClient ||
      !publicClient ||
      !nonCompParParsed ||
      nonCompParParsed <= 0n
    ) {
      return;
    }
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(
        `Encrypting non-competitive tender (${formatUsd(nonCompParParsed, 0)})...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: nonCompParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting tender on BNB Smart Chain Testnet...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "submitNonCompetitiveTender",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Non-competitive tender submitted on-chain.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Non-competitive tender failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReveal() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg("Closing auction and requesting aggregate clearing...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "requestClearingReveal",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Auction closed. Ready for KMS clearing verification.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to close auction."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalizeClearing() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const handles = (await publicClient.readContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "getClearingHandles",
        args: [activeOffering!.seriesId],
      })) as readonly Hex[];

      const publicDec = await withRelayerBackoff(
        "Fetching KMS clearing signatures",
        () =>
          sdk.decryption.decryptPublicValues(
            [...handles] as `0x${string}`[],
            { proof: true, timeout: 60_000 }
          ),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
      );

      const clearNonComp = lookupClearBigInt(
        publicDec.clearValues as Record<string, unknown>,
        handles[0]
      );
      const clearBuckets = handles
        .slice(1)
        .map((h) =>
          lookupClearBigInt(publicDec.clearValues as Record<string, unknown>, h)
        ) as [
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
      ];

      setStatusMsg("Verifying KMS signatures on-chain...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "finalizeClearing",
        args: [
          activeOffering!.seriesId,
          clearNonComp,
          clearBuckets,
          publicDec.decryptionProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Auction finalized and verified on-chain.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Finalization failed."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSettleTender() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg("Settling note allocation and refund...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "settleTender",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecryptedReceipt(null);
      setStatusMsg("Allocation settled. Click Reveal Allocation to view amounts.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Settlement failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecryptReceipt() {
    if (!seriesState) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await readiness.ensurePermit((msg) => setStatusMsg(msg));
      const inputs: Array<{
        encryptedValue: `0x${string}`;
        contractAddress: Address;
      }> = [];
      if (!isZeroHandle(seriesState.wonParHandle)) {
        inputs.push({
          encryptedValue: seriesState.wonParHandle,
          contractAddress: CONTRACTS.cedulaDesk,
        });
      }
      if (!isZeroHandle(seriesState.refundHandle)) {
        inputs.push({
          encryptedValue: seriesState.refundHandle,
          contractAddress: CONTRACTS.cedulaDesk,
        });
      }
      if (inputs.length === 0) {
        setDecryptedReceipt({ wonPar: 0n, refund: 0n });
        return;
      }
      const clearMap = await withRelayerBackoff(
        "Decrypting allocation receipt",
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 90_000 }
      );
      setDecryptedReceipt({
        wonPar: lookupClearBigInt(
          clearMap as Record<string, unknown>,
          seriesState.wonParHandle
        ),
        refund: lookupClearBigInt(
          clearMap as Record<string, unknown>,
          seriesState.refundHandle
        ),
      });
      setStatusMsg("Allocation receipt revealed locally.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reveal receipt."
      );
    } finally {
      setBusy(false);
    }
  }

  function renderPrimaryCta(
    label: string,
    onExecute: () => Promise<void>,
    validAmount: boolean
  ) {
    if (!readiness.isConnected) {
      return (
        <button
          type="button"
          onClick={readiness.connectWallet}
          disabled={readiness.isConnecting}
          className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <Wallet className="w-3.5 h-3.5" />
          {readiness.isConnecting ? "Connecting..." : "Connect Wallet"}
        </button>
      );
    }
    if (!readiness.onBscTestnet) {
      return (
        <button
          type="button"
          onClick={readiness.switchToBscTestnet}
          disabled={readiness.isSwitching}
          className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors"
        >
          {readiness.isSwitching ? "Switching..." : "Switch to BNB Testnet"}
        </button>
      );
    }
    if (!readiness.isSettlementOperator) {
      return (
        <button
          type="button"
          onClick={() => void readiness.handleAuthorizeOperators()}
          disabled={readiness.opBusy}
          className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {readiness.opBusy
            ? "Authorizing access..."
            : "Authorize cUSDC Access"}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void onExecute()}
        disabled={busy || !validAmount}
        className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
      >
        <Lock className="w-3.5 h-3.5" />
        {busy ? "Encrypting & submitting..." : label}
      </button>
    );
  }

  return (
    <div className="desk-card overflow-hidden">
      {/* MODE 1: OPEN AUCTION — Clean 2-Tab Order Ticket (OpenEden Style) */}
      {isOpen && (
        <>
          <div className="px-5 pt-4 pb-3 border-b border-[#E4E5EA]">
            <div className="grid grid-cols-2 p-1 rounded-[6px] bg-[#F1F5F9] gap-1">
              {(
                [
                  { id: "competitive", label: "Competitive Bid" },
                  { id: "noncomp", label: "Non-Competitive" },
                ] as const
              ).map((t) => {
                const active = bidMode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setBidMode(t.id);
                      setErrorMsg(null);
                    }}
                    className={`py-2 px-3 rounded-[4px] text-xs font-medium transition-colors ${
                      active
                        ? "bg-white text-[#0F172A] shadow-xs"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 space-y-4">
            {bidMode === "competitive" ? (
              <>
                {/* Selected Rate Stepper (Replaces Redundant 16-Option Dropdown) */}
                <div className="rounded-[6px] border border-[#E4E5EA] bg-[#FAF9F6] px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-medium text-[#64748B]">
                      Selected discount rate
                    </div>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="font-num text-xl font-semibold text-[#0F172A]">
                        {formatBpsPct(tickRateBps, 3)}
                      </span>
                      <span className="text-[11px] text-[#64748B]">
                        Tick {String(selectedTick).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="font-num text-[11px] text-[#64748B] mt-0.5">
                      Price ${formatPricePer100(tickMetrics.pricePer100)} ·{" "}
                      {formatMilliPct(tickMetrics.investmentRateMilliPct)} BEY
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectTick(Math.max(0, selectedTick - 1))}
                      disabled={selectedTick <= 0}
                      className="h-8 w-8 rounded-[6px] border border-[#CBD5E1] bg-white text-[#0F172A] inline-flex items-center justify-center hover:border-[#0F172A] disabled:opacity-35 transition-colors"
                      title="Decrease rate by 5 bps"
                      aria-label="Decrease rate"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectTick(Math.min(NUM_TICKS - 1, selectedTick + 1))
                      }
                      disabled={selectedTick >= NUM_TICKS - 1}
                      className="h-8 w-8 rounded-[6px] border border-[#CBD5E1] bg-white text-[#0F172A] inline-flex items-center justify-center hover:border-[#0F172A] disabled:opacity-35 transition-colors"
                      title="Increase rate by 5 bps"
                      aria-label="Increase rate"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Amount Input */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#475569]">
                      Tender amount (par)
                    </label>
                    <span className="text-[11px] text-[#64748B]">
                      35% limit:{" "}
                      <span className="font-num">
                        {formatUsd(activeOffering.maxCompetitiveAward, 0)}
                      </span>
                    </span>
                  </div>

                  <div className="desk-input flex items-center px-3.5">
                    <span className="font-num text-base text-[#64748B] select-none">
                      $
                    </span>
                    <input
                      type="text"
                      value={compAmountStr}
                      onChange={(e) => setCompAmountStr(e.target.value)}
                      placeholder="100000"
                      className="w-full bg-transparent px-2 py-3 font-num text-base font-medium text-[#0F172A] focus:outline-none"
                    />
                    <span className="text-xs font-medium text-[#475569] bg-[#F1F5F9] rounded-full px-2.5 py-1 shrink-0">
                      cUSDC
                    </span>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 mt-2">
                    {[
                      { label: "$50k", val: "50000" },
                      { label: "$100k", val: "100000" },
                      { label: "$250k", val: "250000" },
                      {
                        label: "Max 35%",
                        val: (activeOffering.maxCompetitiveAward / USD_UNIT).toString(),
                      },
                    ].map((chip) => {
                      const active =
                        compAmountStr.replace(/[,_\s$]/g, "") === chip.val;
                      return (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => setCompAmountStr(chip.val)}
                          className={`rounded-[5px] border py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? "border-[#0F172A] bg-[#0F172A] text-white"
                              : "border-[#E4E5EA] bg-[#FAF9F6] text-[#475569] hover:border-[#94A3B8] hover:text-[#0F172A]"
                          }`}
                        >
                          {chip.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Subtle Allocation Share Meter */}
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#64748B]">Share of offering</span>
                      <span
                        className={`font-num font-medium ${
                          exceedsStatutoryCap ? "text-[#92400E]" : "text-[#334155]"
                        }`}
                      >
                        {compSharePct.toFixed(1)}% / 35.0% cap
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#E4E5EA] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          exceedsStatutoryCap ? "bg-[#D97706]" : "bg-[#065F46]"
                        }`}
                        style={{
                          width: `${Math.min(100, (compSharePct / 35) * 100)}%`,
                        }}
                      />
                    </div>
                    {exceedsStatutoryCap && compParParsed && (
                      <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-[5px] px-3 py-2 leading-relaxed">
                        Orders above 35% are silently capped on-chain; the excess{" "}
                        <span className="font-num font-semibold">
                          {formatUsd(compParParsed - activeOffering.maxCompetitiveAward, 2)}
                        </span>{" "}
                        is refunded immediately without exposing bid size.
                      </p>
                    )}
                  </div>
                </div>

                {/* Clean 3-Line Financial Summary */}
                <div className="pt-3 border-t border-[#E4E5EA] space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Estimated purchase cash</span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {effectiveCompPar
                        ? formatUsd(
                            computeEstimatedCashCost(
                              effectiveCompPar,
                              tickMetrics.pricePer100
                            ),
                            2
                          )
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Par escrowed (1:1)</span>
                    <span className="font-num text-[#334155]">
                      {effectiveCompPar ? formatUsd(effectiveCompPar, 2) : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Est. discount refund</span>
                    <span className="font-num font-medium text-[#065F46]">
                      {effectiveCompPar
                        ? formatUsd(
                            effectiveCompPar -
                              computeEstimatedCashCost(
                                effectiveCompPar,
                                tickMetrics.pricePer100
                              ),
                            2
                          )
                        : "—"}
                    </span>
                  </div>
                </div>

                {renderPrimaryCta(
                  "Submit Sealed Tender",
                  handleSubmitCompetitive,
                  Boolean(compParParsed && compParParsed > 0n)
                )}
              </>
            ) : (
              <>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Priority fill under US Treasury rules at the final single clearing
                  rate — no rate selection required.
                </p>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-[#475569]">
                      Tender amount (par)
                    </label>
                    <span className="text-[11px] text-[#64748B]">
                      Per-bidder cap:{" "}
                      <span className="font-num">
                        {formatUsd(activeOffering.nonCompCapPerUser, 0)}
                      </span>
                    </span>
                  </div>

                  <div className="desk-input flex items-center px-3.5">
                    <span className="font-num text-base text-[#64748B] select-none">
                      $
                    </span>
                    <input
                      type="text"
                      value={nonCompAmountStr}
                      onChange={(e) => setNonCompAmountStr(e.target.value)}
                      placeholder="50000"
                      className="w-full bg-transparent px-2 py-3 font-num text-base font-medium text-[#0F172A] focus:outline-none"
                    />
                    <span className="text-xs font-medium text-[#475569] bg-[#F1F5F9] rounded-full px-2.5 py-1 shrink-0">
                      cUSDC
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 mt-2">
                    {["25000", "50000", "100000"].map((v) => {
                      const active =
                        nonCompAmountStr.replace(/[,_\s$]/g, "") === v;
                      return (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setNonCompAmountStr(v)}
                          className={`rounded-[5px] border py-1.5 text-[11px] font-medium transition-colors ${
                            active
                              ? "border-[#0F172A] bg-[#0F172A] text-white"
                              : "border-[#E4E5EA] bg-[#FAF9F6] text-[#475569] hover:border-[#94A3B8] hover:text-[#0F172A]"
                          }`}
                        >
                          ${Number(v) / 1000}k
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#E4E5EA] space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Execution price</span>
                    <span className="font-medium text-[#0F172A]">
                      Single clearing rate
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Allocation priority</span>
                    <span className="font-medium text-[#065F46]">
                      Filled before competitive bids
                    </span>
                  </div>
                </div>

                {renderPrimaryCta(
                  "Submit Non-Competitive Tender",
                  handleSubmitNonComp,
                  Boolean(nonCompParParsed && nonCompParParsed > 0n)
                )}
              </>
            )}

            {/* Quiet Privacy Reassurance + Toggleable Technical Specs */}
            <div className="pt-2 border-t border-[#E4E5EA] space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-[#065F46]" />
                  Rate &amp; size encrypted locally before sending
                </span>
                <button
                  type="button"
                  onClick={() => setShowSpecs((s) => !s)}
                  className="inline-flex items-center gap-1 text-[#475569] hover:text-[#0F172A] font-medium shrink-0"
                >
                  <Info className="w-3 h-3" />
                  Specs
                </button>
              </div>

              {showSpecs && (
                <div className="rounded-[5px] bg-[#FAF9F6] border border-[#E4E5EA] p-3 text-[11px] text-[#475569] space-y-1">
                  <div>
                    Protocol: <strong className="text-[#0F172A]">Zama FHEVM v0.14 + ERC-7984</strong>
                  </div>
                  <div>
                    Ciphertext types:{" "}
                    <span className="font-num text-[#0F172A]">
                      {bidMode === "competitive"
                        ? "euint8 tick + euint64 par (1 ZK proof)"
                        : "euint64 par (1 ZK proof)"}
                    </span>
                  </div>
                  <div>
                    Access control: Bidder &amp; designated compliance auditor only
                  </div>
                </div>
              )}

              {/* Keeper / Owner Early Close Access (hidden from regular bidders!) */}
              {canRequestReveal && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAdminClose((v) => !v)}
                    className="w-full flex items-center justify-between text-[11px] text-[#64748B] hover:text-[#0F172A] py-1"
                  >
                    <span>Auction administration</span>
                    {showAdminClose ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {showAdminClose && (
                    <div className="mt-1.5 rounded-[5px] border border-[#E4E5EA] bg-[#FAF9F6] p-3 space-y-2">
                      <p className="text-[11px] text-[#64748B]">
                        {nowSec >= activeOffering.closeTimestamp
                          ? "Bidding window has ended. Trigger aggregate clearing."
                          : "Issuer early close available to begin KMS aggregate clearing."}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleRequestReveal()}
                        disabled={!readiness.onBscTestnet || busy}
                        className="w-full rounded-[5px] border border-[#0F172A] bg-white text-[#0F172A] py-1.5 text-xs font-medium hover:bg-[#0F172A] hover:text-white disabled:opacity-40 transition-colors"
                      >
                        Close &amp; Trigger Clearing
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* MODE 2: REVEAL PENDING — Focused KMS Verification Ticket */}
      {isRevealPending && (
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Auction clearing verification
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Aggregate demand totals are awaiting threshold decryption proof.
              </p>
            </div>
            <span className="badge-neutral">Pending</span>
          </div>

          <div className="rounded-[6px] border border-[#E4E5EA] divide-y divide-[#E4E5EA]">
            <div className="p-3.5 flex items-center justify-between text-xs">
              <span className="text-[#0F172A] font-medium">
                1. Bidding window closed
              </span>
              <CheckCircle2 className="w-4 h-4 text-[#065F46]" />
            </div>
            <div className="p-3.5 flex items-center justify-between text-xs">
              <span className="text-[#64748B]">
                2. KMS signature verification
              </span>
              <span className="badge-sealed">Ready</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleFinalizeClearing()}
            disabled={!readiness.onBscTestnet || busy}
            className="w-full rounded-[6px] bg-[#065F46] text-white py-3 px-4 text-xs font-medium hover:bg-[#047857] disabled:opacity-40 transition-colors"
          >
            {busy
              ? "Verifying KMS signatures..."
              : "Verify KMS Signatures & Finalize"}
          </button>
        </div>
      )}

      {/* MODE 3: FINALIZED — Focused Allocation & Settlement Ticket */}
      {isFinalized && (
        <div className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Allocation &amp; settlement
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5 whitespace-nowrap">
                Single price ·{" "}
                <span className="font-num">{formatUtcDate(activeOffering.closeTimestamp)}</span>
              </p>
            </div>
            <span className="badge-verified shrink-0">
              <ShieldCheck className="w-3 h-3" />
              Finalized
            </span>
          </div>

          {/* Cleared Terms Summary */}
          <div className="rounded-[6px] bg-[#FAF9F6] border border-[#E4E5EA] p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#64748B]">High rate (stop-out)</span>
              <span className="font-num font-semibold text-[#065F46]">
                {formatBpsPct(res.highRateBps, 3)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Issue price / $100</span>
              <span className="font-num font-medium text-[#0F172A]">
                ${formatPricePer100(res.pricePer100)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Allotted at high</span>
              <span className="font-num text-[#0F172A]">
                {formatBpsPct(res.allottedAtHighBps, 2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">365d investment rate</span>
              <span className="font-num text-[#0F172A]">
                {formatMilliPct(res.investmentRateMilliPct)}
              </span>
            </div>
          </div>

          {/* Personal Settlement Status */}
          <div className="rounded-[6px] border border-[#E4E5EA] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#0F172A]">
                Your position
              </span>
              <span
                className={
                  seriesState?.settled
                    ? "badge-verified"
                    : seriesState?.hasParticipated
                    ? "badge-sealed"
                    : "badge-neutral"
                }
              >
                {seriesState?.settled
                  ? "Settled"
                  : seriesState?.hasParticipated
                  ? "Ready to settle"
                  : readiness.isConnected
                  ? "No tender"
                  : "Connect wallet"}
              </span>
            </div>

            {!readiness.isConnected ? (
              <button
                type="button"
                onClick={readiness.connectWallet}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-2.5 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Wallet to Check Allocation
              </button>
            ) : !seriesState?.settled ? (
              <button
                type="button"
                onClick={() => void handleSettleTender()}
                disabled={
                  !readiness.onBscTestnet || !seriesState?.hasParticipated || busy
                }
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-2.5 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
              >
                {seriesState?.hasParticipated
                  ? busy
                    ? "Settling allocation..."
                    : "Settle Allocation & Refund"
                  : "No tender submitted for this series"}
              </button>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">
                    Allocation ({activeOffering.symbol})
                  </span>
                  <span className="font-num font-semibold text-[#0F172A]">
                    {decryptedReceipt
                      ? formatUsd(decryptedReceipt.wonPar, 2)
                      : "Sealed"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Discount / excess refund</span>
                  <span className="font-num font-semibold text-[#065F46]">
                    {decryptedReceipt
                      ? `${formatUsd(decryptedReceipt.refund, 2)} cUSDC`
                      : "Sealed"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDecryptReceipt()}
                  disabled={!readiness.onBscTestnet || busy}
                  className="w-full rounded-[6px] border border-[#065F46] bg-white text-[#065F46] py-2 text-xs font-medium hover:bg-[#ECFDF5] inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  {busy
                    ? "Revealing..."
                    : readiness.hasPermit
                    ? "Reveal Allocation Receipt"
                    : "Permit & Reveal Allocation"}
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenRepoForSeries(activeOffering.seriesId)}
            className="w-full rounded-[6px] border border-[#CBD5E1] bg-white hover:border-[#0F172A] py-2.5 px-4 text-xs font-medium text-[#0F172A] transition-colors inline-flex items-center justify-between"
          >
            <span className="inline-flex items-center gap-2">
              <Landmark className="w-3.5 h-3.5 text-[#065F46]" />
              Finance position in Overnight Repo
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
          </button>
        </div>
      )}

      {/* Action Feedback Bar */}
      {(statusMsg || errorMsg) && (
        <div
          className={`mx-5 mb-5 rounded-[6px] p-3 border text-xs space-y-1 ${
            errorMsg
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
          }`}
        >
          <div className="flex items-start gap-1.5 break-words">
            {errorMsg && <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />}
            <span>{errorMsg || statusMsg}</span>
          </div>
          {lastTxHash && (
            <a
              href={bscScanTx(lastTxHash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline font-medium"
            >
              View on BscScan
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
