import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  EyeOff,
  KeyRound,
  Landmark,
  Lock,
  ShieldAlert,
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
  formatHandle,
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

type AuctionTicketTab = "competitive" | "noncomp" | "clearing";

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

  const [tab, setTab] = useState<AuctionTicketTab>("competitive");
  const [compAmountStr, setCompAmountStr] = useState("100000");
  const [nonCompAmountStr, setNonCompAmountStr] = useState("50000");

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
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  useEffect(() => {
    if (!activeOffering) return;
    if (
      activeOffering.phase === "Finalized" &&
      (tab === "competitive" || tab === "noncomp")
    ) {
      setTab("clearing");
    } else if (activeOffering.phase === "Open" && tab === "clearing") {
      setTab("competitive");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOffering?.seriesId, activeOffering?.phase]);

  if (!activeOffering) {
    return (
      <div className="desk-card p-6 text-center text-xs font-mono text-[#64748B]">
        Select an offering to open the auction ticket.
      </div>
    );
  }

  const isOpen = activeOffering.phase === "Open";
  const isRevealPending = activeOffering.phase === "RevealPending";
  const isFinalized = activeOffering.phase === "Finalized";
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
        `Encrypting tick #${selectedTick} (euint8) & par ${formatUsd(compParParsed, 2)} (euint64) in 1 ZK proof...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [
          { value: BigInt(selectedTick), type: "euint8" },
          { value: compParParsed, type: "euint64" },
        ],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting submitCompetitiveTender transaction...");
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
      setStatusMsg(
        `Competitive tender submitted on-chain (sealed at Tick #${selectedTick}).`
      );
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
        `Encrypting non-competitive tender ${formatUsd(nonCompParParsed, 2)} (euint64)...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: nonCompParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting submitNonCompetitiveTender transaction...");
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
      setStatusMsg("Step 1/3: Marking 17 aggregate handles publicly decryptable...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "requestClearingReveal",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg(
        "Reveal requested. Proceed to Step 2 + 3 to fetch KMS proof & finalize."
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "requestClearingReveal failed."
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
        "Step 2/3: Fetching KMS public decryption proof (17 handles)",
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

      setStatusMsg("Step 3/3: Verifying KMS signatures on-chain (FHE.checkSignatures)...");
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
      setStatusMsg(
        "Auction finalized! Official US Treasury Results sheet verified on-chain."
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "finalizeClearing failed."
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
      setStatusMsg("Executing uniform settlement (cBOND mint + cUSDC refund)...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "settleTender",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecryptedReceipt(null);
      setStatusMsg(
        "Settlement complete. Click 'Decrypt Settlement Receipt' to reveal your allocation."
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "settleTender failed.");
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
        setStatusMsg("Settlement receipt is zero.");
        return;
      }
      const clearMap = await withRelayerBackoff(
        "Decrypting settlement receipt",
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
      setStatusMsg("Settlement receipt decrypted locally.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to decrypt settlement receipt."
      );
    } finally {
      setBusy(false);
    }
  }

  function renderBidActionButton(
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
          className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <Wallet className="w-3.5 h-3.5" />
          {readiness.isConnecting ? "Connecting Wallet..." : "Connect Wallet to Bid"}
        </button>
      );
    }
    if (!readiness.onBscTestnet) {
      return (
        <button
          type="button"
          onClick={readiness.switchToBscTestnet}
          disabled={readiness.isSwitching}
          className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors"
        >
          {readiness.isSwitching ? "Switching Network..." : "Switch to BSC Testnet (97)"}
        </button>
      );
    }
    if (!readiness.isSettlementOperator && isOpen) {
      return (
        <button
          type="button"
          onClick={() => void readiness.handleAuthorizeOperators()}
          disabled={readiness.opBusy}
          className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <KeyRound className="w-3.5 h-3.5" />
          {readiness.opBusy
            ? "Authorizing Desk Operator..."
            : "Step 1/2: Authorize cUSDC Operator (ERC-7984)"}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void onExecute()}
        disabled={!isOpen || busy || !validAmount}
        className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
      >
        <Lock className="w-3.5 h-3.5" />
        {busy ? "Encrypting & Submitting..." : label}
      </button>
    );
  }

  const tabs: Array<{ id: AuctionTicketTab; label: string }> = [
    { id: "competitive", label: "Competitive" },
    { id: "noncomp", label: "Non-Comp" },
    { id: "clearing", label: "Clear & Settle" },
  ];

  return (
    <div className="desk-card overflow-hidden">
      {/* Ticket Header + Clean 3-Tab Segmented Switcher (Zero Truncation) */}
      <div className="px-5 pt-4 pb-3 border-b border-[#E4E5EA] bg-[#FAF9F6] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
              Execution Ticket · #{activeOffering.seriesId.toString()}
            </div>
            <div className="font-mono text-xs font-semibold text-[#0F172A] mt-0.5">
              {activeOffering.symbol}
            </div>
          </div>
          <span className={isFinalized ? "badge-verified" : "badge-sealed"}>
            {isFinalized ? "Finalized" : activeOffering.phase}
          </span>
        </div>

        <div className="grid grid-cols-3 p-1 rounded-[5px] bg-[#ECECE7] gap-1">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setErrorMsg(null);
                }}
                className={`py-1.5 px-2 rounded-[4px] text-xs font-medium transition-all ${
                  active
                    ? "bg-white text-[#0F172A] shadow-xs"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* TAB 1: COMPETITIVE */}
        {tab === "competitive" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Competitive Sealed Tender
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Tick (<code className="font-mono text-[10px]">euint8</code>) and par (
                  <code className="font-mono text-[10px]">euint64</code>) encrypted client-side in 1 ZK proof.
                </p>
              </div>
              <span className="badge-sealed">
                <Lock className="w-2.5 h-2.5" />
                35% Cap
              </span>
            </div>

            {!isOpen && (
              <div className="rounded-[4px] p-3 border border-[#FDE68A] bg-[#FFFBEB] text-[11px] text-[#92400E]">
                Series <strong>{activeOffering.symbol}</strong> is{" "}
                <strong>{activeOffering.phase}</strong>. Select an{" "}
                <strong>Open</strong> series on the left to submit new tenders.
              </div>
            )}

            {/* Tick Selector */}
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B] mb-1.5">
                Discount Rate Tick (Click Ladder or Choose)
              </label>
              <select
                value={selectedTick}
                onChange={(e) => onSelectTick(Number(e.target.value))}
                disabled={!isOpen}
                className="desk-input w-full px-3 py-2.5 font-num text-xs"
              >
                {Array.from({ length: NUM_TICKS }, (_, tick) => {
                  const r =
                    activeOffering.baseRateBps + tick * activeOffering.tickStepBps;
                  const m = computeTickMetrics(r, activeOffering.termDays);
                  return (
                    <option key={tick} value={tick}>
                      Tick {String(tick).padStart(2, "0")} · {formatBpsPct(r, 3)} — Price{" "}
                      {formatPricePer100(m.pricePer100)} · BEY{" "}
                      {formatMilliPct(m.investmentRateMilliPct)}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* Par Input + Adornments + Presets */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                  Par Tender Amount
                </label>
                <span className="font-num text-[10px] text-[#64748B]">
                  Statutory Max: {formatUsd(activeOffering.maxCompetitiveAward, 0)}
                </span>
              </div>

              <div className="desk-input flex items-center px-3">
                <span className="font-num text-sm text-[#64748B] select-none">$</span>
                <input
                  type="text"
                  value={compAmountStr}
                  onChange={(e) => setCompAmountStr(e.target.value)}
                  disabled={!isOpen}
                  placeholder="100000"
                  className="w-full bg-transparent px-2 py-2.5 font-num text-sm font-medium text-[#0F172A] focus:outline-none"
                />
                <span className="font-mono text-[10px] uppercase text-[#64748B] bg-[#FAF9F6] border border-[#E4E5EA] rounded-[3px] px-1.5 py-0.5 shrink-0">
                  cUSDC
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 mt-2">
                {[
                  { label: "$50k", val: "50000" },
                  { label: "$100k", val: "100000" },
                  { label: "$250k", val: "250000" },
                  {
                    label: "35% Cap",
                    val: (activeOffering.maxCompetitiveAward / USD_UNIT).toString(),
                  },
                ].map((chip) => {
                  const isMatch = compAmountStr.replace(/[,_\s$]/g, "") === chip.val;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setCompAmountStr(chip.val)}
                      disabled={!isOpen}
                      className={`rounded-[4px] border py-1 text-[10px] font-mono transition-colors disabled:opacity-40 ${
                        isMatch
                          ? "border-[#0F172A] bg-[#0F172A] text-white"
                          : "border-[#E4E5EA] bg-[#FAF9F6] text-[#334155] hover:border-[#0F172A]"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* 35% Statutory Cap Gauge */}
              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#64748B]">31 CFR § 356.22 Allocation Share</span>
                  <span
                    className={
                      exceedsStatutoryCap
                        ? "text-[#92400E] font-medium"
                        : "text-[#334155]"
                    }
                  >
                    {compSharePct.toFixed(1)}% / 35.0% Cap
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E4E5EA] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      exceedsStatutoryCap ? "bg-[#D97706]" : "bg-[#065F46]"
                    }`}
                    style={{
                      width: `${Math.min(100, (compSharePct / 35) * 100)}%`,
                    }}
                  />
                </div>
                {exceedsStatutoryCap && compParParsed && (
                  <p className="text-[10px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-[3px] px-2 py-1.5 mt-1.5 leading-relaxed">
                    Homomorphic whale cap preview: excess{" "}
                    <span className="font-num font-semibold">
                      {formatUsd(compParParsed - activeOffering.maxCompetitiveAward, 2)}
                    </span>{" "}
                    is silently capped via <code className="font-mono">FHE.min</code> and refunded in{" "}
                    <code className="font-mono">cUSDC</code> without reverting or leaking bid size.
                  </p>
                )}
              </div>
            </div>

            {/* Stripe-Style Financial + Privacy Receipt */}
            <div className="desk-subcard divide-y divide-[#E4E5EA] text-xs">
              <div className="p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Selected Rate · Price / $100</span>
                  <span className="font-num font-medium text-[#0F172A]">
                    {formatBpsPct(tickRateBps, 3)} · {formatPricePer100(tickMetrics.pricePer100)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Est. Cash at Selected Tick</span>
                  <span className="font-num font-semibold text-[#0F172A]">
                    {effectiveCompPar
                      ? formatUsd(
                          computeEstimatedCashCost(effectiveCompPar, tickMetrics.pricePer100),
                          2
                        )
                      : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Max Par Escrowed (1:1)</span>
                  <span className="font-num text-[#334155]">
                    {effectiveCompPar ? formatUsd(effectiveCompPar, 2) : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Implied Discount Refund</span>
                  <span className="font-num font-medium text-[#065F46]">
                    {effectiveCompPar
                      ? formatUsd(
                          effectiveCompPar -
                            computeEstimatedCashCost(effectiveCompPar, tickMetrics.pricePer100),
                          2
                        )
                      : "—"}
                  </span>
                </div>
              </div>

              <div className="px-3.5 py-2.5 bg-white/60 flex items-center justify-between gap-2 text-[10px] font-mono text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 text-[#334155]">
                  <EyeOff className="w-3 h-3 text-[#92400E]" />
                  Public chain sees: <strong className="font-medium">euint8 + euint64</strong>
                </span>
                <span>ACL: You + Auditor</span>
              </div>
            </div>

            {renderBidActionButton(
              "Encrypt & Submit Competitive Tender",
              handleSubmitCompetitive,
              Boolean(compParParsed && compParParsed > 0n)
            )}
          </div>
        )}

        {/* TAB 2: NON-COMPETITIVE */}
        {tab === "noncomp" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Non-Competitive Tender
                </h3>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Priority allocation under 31 CFR § 356.20(a)(1) at the uniform clearing rate.
                </p>
              </div>
              <span className="badge-neutral">Priority Fill</span>
            </div>

            {!isOpen && (
              <div className="rounded-[4px] p-3 border border-[#FDE68A] bg-[#FFFBEB] text-[11px] text-[#92400E]">
                Series <strong>{activeOffering.symbol}</strong> is{" "}
                <strong>{activeOffering.phase}</strong>. Select an{" "}
                <strong>Open</strong> series to submit non-competitive tenders.
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                  Par Tender Amount
                </label>
                <span className="font-num text-[10px] text-[#64748B]">
                  Bidder Cap: {formatUsd(activeOffering.nonCompCapPerUser, 0)}
                </span>
              </div>

              <div className="desk-input flex items-center px-3">
                <span className="font-num text-sm text-[#64748B] select-none">$</span>
                <input
                  type="text"
                  value={nonCompAmountStr}
                  onChange={(e) => setNonCompAmountStr(e.target.value)}
                  disabled={!isOpen}
                  placeholder="50000"
                  className="w-full bg-transparent px-2 py-2.5 font-num text-sm font-medium text-[#0F172A] focus:outline-none"
                />
                <span className="font-mono text-[10px] uppercase text-[#64748B] bg-[#FAF9F6] border border-[#E4E5EA] rounded-[3px] px-1.5 py-0.5 shrink-0">
                  cUSDC
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {["25000", "50000", "100000"].map((v) => {
                  const isMatch = nonCompAmountStr.replace(/[,_\s$]/g, "") === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setNonCompAmountStr(v)}
                      disabled={!isOpen}
                      className={`rounded-[4px] border py-1 text-[10px] font-mono transition-colors disabled:opacity-40 ${
                        isMatch
                          ? "border-[#0F172A] bg-[#0F172A] text-white"
                          : "border-[#E4E5EA] bg-[#FAF9F6] text-[#334155] hover:border-[#0F172A]"
                      }`}
                    >
                      ${Number(v) / 1000}k
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="desk-subcard divide-y divide-[#E4E5EA] text-[11px] text-[#475569]">
              <div className="p-3.5 leading-relaxed">
                Non-competitive tenders encrypt only par size (
                <code className="font-mono text-[10px]">euint64</code>) and clear ahead
                of competitive bids at the single stop-out yield. Excess above{" "}
                <span className="font-num font-medium text-[#0F172A]">
                  {formatUsd(activeOffering.nonCompCapPerUser, 0)}
                </span>{" "}
                is refunded homomorphically.
              </div>
              <div className="px-3.5 py-2.5 bg-white/60 flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 text-[#334155]">
                  <EyeOff className="w-3 h-3 text-[#92400E]" />
                  Public chain sees: <strong className="font-medium">euint64 only</strong>
                </span>
                <span>ACL: You + Auditor</span>
              </div>
            </div>

            {renderBidActionButton(
              "Encrypt & Submit Non-Comp Tender",
              handleSubmitNonComp,
              Boolean(nonCompParParsed && nonCompParParsed > 0n)
            )}
          </div>
        )}

        {/* TAB 3: CLEARING & SETTLEMENT */}
        {tab === "clearing" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                3-Step KMS Clearing &amp; Uniform Settlement
              </h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Self-relaying decryption of 17 aggregate handles only. Individual bids stay sealed forever.
              </p>
            </div>

            <div className="border border-[#E4E5EA] rounded-[4px] divide-y divide-[#E4E5EA] bg-white">
              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#64748B]">
                    Step 1 · Mark Aggregates Decryptable
                  </div>
                  <div className="text-xs text-[#0F172A] mt-0.5">
                    {isOpen
                      ? canRequestReveal
                        ? "Ready to close & request reveal"
                        : `Closes ${formatUtcDate(activeOffering.closeTimestamp)}`
                      : "Completed (17 handles marked)"}
                  </div>
                </div>
                {isOpen ? (
                  <button
                    type="button"
                    onClick={() => void handleRequestReveal()}
                    disabled={!readiness.onBscTestnet || !canRequestReveal || busy}
                    className="rounded-[4px] text-[11px] font-medium bg-[#0F172A] text-white px-3 py-1.5 hover:bg-[#1E293B] disabled:opacity-40 shrink-0"
                  >
                    Request Reveal
                  </button>
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                )}
              </div>

              <div className="p-3.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#64748B]">
                    Step 2 + 3 · KMS Proof &amp; Finalize
                  </div>
                  <div className="text-xs text-[#0F172A] mt-0.5">
                    {isFinalized
                      ? "Verified via FHE.checkSignatures"
                      : isRevealPending
                      ? "Awaiting Relayer proof + on-chain finalize"
                      : "Pending Step 1"}
                  </div>
                </div>
                {isFinalized ? (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleFinalizeClearing()}
                    disabled={!readiness.onBscTestnet || !isRevealPending || busy}
                    className="rounded-[4px] text-[11px] font-medium bg-[#065F46] text-white px-3 py-1.5 hover:bg-[#047857] disabled:opacity-40 shrink-0"
                  >
                    Fetch &amp; Finalize
                  </button>
                )}
              </div>
            </div>

            <div className="desk-subcard p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A]">
                  Your Uniform Settlement Receipt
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
                    ? "Ready to Settle"
                    : "No Bid"}
                </span>
              </div>

              {!seriesState?.settled ? (
                <button
                  type="button"
                  onClick={() => void handleSettleTender()}
                  disabled={
                    !readiness.onBscTestnet ||
                    !isFinalized ||
                    !seriesState?.hasParticipated ||
                    busy
                  }
                  className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-3 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                >
                  Settle Tender (Uniform cBOND + cUSDC Call Graph)
                </button>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">
                      Allocation ({activeOffering.symbol})
                    </span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {decryptedReceipt
                        ? `${formatUsd(decryptedReceipt.wonPar, 6)} cBOND`
                        : formatHandle(seriesState.wonParHandle)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Discount / Losing Refund</span>
                    <span className="font-num font-semibold text-[#065F46]">
                      {decryptedReceipt
                        ? `${formatUsd(decryptedReceipt.refund, 6)} cUSDC`
                        : formatHandle(seriesState.refundHandle)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDecryptReceipt()}
                    disabled={!readiness.onBscTestnet || busy}
                    className="w-full rounded-[4px] mt-1 border border-[#065F46] bg-white text-[#065F46] py-2 text-[11px] font-medium hover:bg-[#ECFDF5] inline-flex items-center justify-center gap-1.5"
                  >
                    <Unlock className="w-3 h-3" />
                    {readiness.hasPermit
                      ? "Decrypt Settlement Receipt"
                      : "Sign Permit & Decrypt Receipt"}
                  </button>
                </div>
              )}
            </div>

            {isFinalized && (
              <button
                type="button"
                onClick={() => onOpenRepoForSeries(activeOffering.seriesId)}
                className="w-full rounded-[4px] border border-[#E4E5EA] bg-[#FAF9F6] hover:border-[#0F172A] py-2.5 px-3 text-xs font-medium text-[#0F172A] transition-colors inline-flex items-center justify-between"
              >
                <span className="inline-flex items-center gap-2">
                  <Landmark className="w-3.5 h-3.5 text-[#065F46]" />
                  Finance settled {activeOffering.symbol} in Overnight Repo
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#64748B]" />
              </button>
            )}
          </div>
        )}

        {/* Action Feedback Bar */}
        {(statusMsg || errorMsg) && (
          <div
            className={`rounded-[4px] p-3 border text-[11px] font-mono space-y-1 ${
              errorMsg
                ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
            }`}
          >
            <div className="flex items-start gap-1.5 break-words">
              {errorMsg && <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
              <span>{errorMsg || statusMsg}</span>
            </div>
            {lastTxHash && (
              <a
                href={bscScanTx(lastTxHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline"
              >
                View on BscScan Testnet
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
