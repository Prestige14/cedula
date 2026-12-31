import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  KeyRound,
  Lock,
  Minus,
  Plus,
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
import { recordSeriesProofTx } from "../hooks/useSeriesProofs.ts";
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
  onOpenFinancing: () => void;
}

function formatShortPrice(pricePer100: bigint): string {
  return `$${(Number(pricePer100) / 1_000_000).toFixed(2)}`;
}

export function ExecutionTicket({
  activeOffering,
  deskOwner,
  seriesState,
  selectedTick,
  readiness,
  onSelectTick,
  onRefresh,
  onOpenFinancing,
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
  const [showDetails, setShowDetails] = useState(false);
  const [showAdminClose, setShowAdminClose] = useState(false);
  const [redeemAmountStr, setRedeemAmountStr] = useState("100000");
  const [reserveAmountStr, setReserveAmountStr] = useState("500000");
  const [showFundReserve, setShowFundReserve] = useState(false);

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
    setShowFundReserve(false);
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  if (!activeOffering) {
    return (
      <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] p-7 text-sm text-[#64748B]">
        Select an offering to place an order.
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
        `Encrypting bid (${formatBpsPct(tickRateBps, 2)} · ${formatUsd(compParParsed, 0)})...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [
          { value: BigInt(selectedTick), type: "euint8" },
          { value: compParParsed, type: "euint64" },
        ],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting sealed bid...");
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
      setStatusMsg("Sealed competitive bid submitted.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Bid submission failed.");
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
        `Encrypting non-competitive bid (${formatUsd(nonCompParParsed, 0)})...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: nonCompParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });

      setStatusMsg("Submitting sealed bid...");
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
      setStatusMsg("Non-competitive bid submitted.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Bid submission failed.");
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
      setStatusMsg("Closing auction and requesting clearing...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "requestClearingReveal",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Auction closed. Ready for clearing verification.");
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
        "Fetching clearing verification signatures",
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

      setStatusMsg("Finalizing clearing on-chain...");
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
      recordSeriesProofTx(activeOffering!.seriesId, "clearing", hash);
      setLastTxHash(hash);
      setStatusMsg("Auction finalized and verified.");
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
      recordSeriesProofTx(activeOffering!.seriesId, "settlement", hash);
      setLastTxHash(hash);
      setDecryptedReceipt(null);
      setStatusMsg("Allocation settled.");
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
      setStatusMsg("Allocation revealed locally.");
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reveal allocation."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRedeemAtMaturity() {
    const parsed = parseUsdInput(redeemAmountStr);
    if (
      !readiness.address ||
      !walletClient ||
      !publicClient ||
      !parsed ||
      parsed <= 0n
    ) {
      return;
    }
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Encrypting redemption amount (${formatUsd(parsed, 0)})...`);
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: parsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });
      setStatusMsg("Redeeming notes 1:1 for confidential cUSDC...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "redeemAtMaturity",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      recordSeriesProofTx(activeOffering!.seriesId, "redemption", hash);
      setLastTxHash(hash);
      setStatusMsg(`Redeemed ${formatUsd(parsed, 2)} par at maturity.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Redemption failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFundRedemptionReserve() {
    const parsed = parseUsdInput(reserveAmountStr);
    if (!walletClient || !publicClient || !parsed || parsed <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Depositing ${formatUsd(parsed, 0)} to redemption reserve...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "fundRedemptionReserve",
        args: [activeOffering!.seriesId, parsed],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg(`Redemption reserve funded with ${formatUsd(parsed, 2)}.`);
      setShowFundReserve(false);
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to fund redemption reserve."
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
          className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white px-4 text-[16px] font-medium disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <Wallet className="w-4 h-4" />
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
          className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white px-4 text-[16px] font-medium disabled:opacity-40 transition-colors"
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
          className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white px-4 text-[16px] font-medium disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
        >
          <KeyRound className="w-4 h-4" />
          {readiness.opBusy
            ? "Authorizing access..."
            : "Authorize Trading Access"}
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => void onExecute()}
        disabled={busy || !validAmount}
        className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white px-4 text-[16px] font-medium disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
      >
        <Lock className="w-4 h-4" />
        {busy ? "Encrypting & submitting..." : label}
      </button>
    );
  }

  return (
    <div className="rounded-xl bg-[#F8FAFC] border border-[#E5E7EB] p-6 sm:p-7 space-y-6">
      {/* MODE 1: OPEN AUCTION ORDER SLIP (Flat, Breathable, Zero Nested Boxes) */}
      {isOpen && (
        <>
          <div className="flex items-center gap-6 border-b border-[#E5E7EB]">
            {(
              [
                { id: "competitive", label: "Competitive" },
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
                  className={`pb-3 text-[15px] font-medium border-b-2 -mb-px transition-colors ${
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

          {bidMode === "competitive" ? (
            <div className="space-y-6">
              {/* Flat Selected Rate Row */}
              <div>
                <div className="text-sm text-[#64748B]">Discount rate</div>
                <div className="flex items-center justify-between gap-3 mt-1">
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="font-num text-[30px] font-semibold text-[#0F172A] leading-none">
                      {formatBpsPct(tickRateBps, 2)}
                    </span>
                    <span
                      className="text-sm text-[#64748B] whitespace-nowrap"
                      title={`$${formatPricePer100(tickMetrics.pricePer100)} per $100 par`}
                    >
                      Price {formatShortPrice(tickMetrics.pricePer100)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectTick(Math.max(0, selectedTick - 1))}
                      disabled={selectedTick <= 0}
                      className="h-9 w-9 rounded-lg bg-white border border-[#E2E8F0] text-[#0F172A] inline-flex items-center justify-center hover:border-[#162B4D] disabled:opacity-35 transition-colors"
                      aria-label="Decrease rate"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectTick(Math.min(NUM_TICKS - 1, selectedTick + 1))
                      }
                      disabled={selectedTick >= NUM_TICKS - 1}
                      className="h-9 w-9 rounded-lg bg-white border border-[#E2E8F0] text-[#0F172A] inline-flex items-center justify-center hover:border-[#162B4D] disabled:opacity-35 transition-colors"
                      aria-label="Increase rate"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Order Amount */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <label className="text-[#475569]">Order amount</label>
                  <span className="text-[#64748B]">
                    Max{" "}
                    <span className="font-num">
                      {formatUsd(activeOffering.maxCompetitiveAward, 0)}
                    </span>
                  </span>
                </div>

                <div className="field-input flex items-center px-4 h-[52px]">
                  <span className="font-num text-lg text-[#64748B] select-none">
                    $
                  </span>
                  <input
                    type="text"
                    value={compAmountStr}
                    onChange={(e) => setCompAmountStr(e.target.value)}
                    placeholder="100000"
                    className="w-full bg-transparent px-2.5 font-num text-[20px] font-medium text-[#0F172A] focus:outline-none"
                  />
                  <span className="text-sm font-medium text-[#64748B] shrink-0">
                    cUSDC
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  {[
                    { label: "$50k", val: "50000" },
                    { label: "$100k", val: "100000" },
                    { label: "$250k", val: "250000" },
                    {
                      label: "Max",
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
                        className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
                          active
                            ? "bg-[#162B4D] text-white"
                            : "bg-[#E2E8F0]/60 text-[#334155] hover:bg-[#E2E8F0]"
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                {exceedsStatutoryCap && compParParsed && (
                  <p className="text-sm text-[#92400E] bg-[#FFFBEB] rounded-lg px-3.5 py-2.5 leading-relaxed">
                    Orders above the 35% limit are automatically capped; the excess{" "}
                    <span className="font-num font-semibold">
                      {formatUsd(
                        compParParsed - activeOffering.maxCompetitiveAward,
                        2
                      )}
                    </span>{" "}
                    is refunded privately.
                  </p>
                )}
              </div>

              {/* Clean 3-Row Summary */}
              <div className="pt-5 border-t border-[#E5E7EB] space-y-2.5 text-[15px]">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Estimated cost</span>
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
                  <span className="text-[#64748B]">Deposit required</span>
                  <span className="font-num text-[#334155]">
                    {effectiveCompPar ? formatUsd(effectiveCompPar, 2) : "—"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Estimated discount</span>
                  <span className="font-num font-medium text-[#047857]">
                    {effectiveCompPar
                      ? `+${formatUsd(
                          effectiveCompPar -
                            computeEstimatedCashCost(
                              effectiveCompPar,
                              tickMetrics.pricePer100
                            ),
                          2
                        )}`
                      : "—"}
                  </span>
                </div>
              </div>

              {renderPrimaryCta(
                "Submit Sealed Bid",
                handleSubmitCompetitive,
                Boolean(compParParsed && compParParsed > 0n)
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <p className="text-sm text-[#475569] leading-relaxed">
                Receive priority allocation at the final single clearing rate without specifying a bid rate.
              </p>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-sm">
                  <label className="text-[#475569]">Order amount</label>
                  <span className="text-[#64748B]">
                    Limit{" "}
                    <span className="font-num">
                      {formatUsd(activeOffering.nonCompCapPerUser, 0)}
                    </span>
                  </span>
                </div>

                <div className="field-input flex items-center px-4 h-[52px]">
                  <span className="font-num text-lg text-[#64748B] select-none">
                    $
                  </span>
                  <input
                    type="text"
                    value={nonCompAmountStr}
                    onChange={(e) => setNonCompAmountStr(e.target.value)}
                    placeholder="50000"
                    className="w-full bg-transparent px-2.5 font-num text-[20px] font-medium text-[#0F172A] focus:outline-none"
                  />
                  <span className="text-sm font-medium text-[#64748B] shrink-0">
                    cUSDC
                  </span>
                </div>

                <div className="flex items-center gap-2 pt-0.5">
                  {["25000", "50000", "100000"].map((v) => {
                    const active =
                      nonCompAmountStr.replace(/[,_\s$]/g, "") === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setNonCompAmountStr(v)}
                        className={`flex-1 py-2 rounded-md text-sm font-medium transition-colors ${
                          active
                            ? "bg-[#162B4D] text-white"
                            : "bg-[#E2E8F0]/60 text-[#334155] hover:bg-[#E2E8F0]"
                        }`}
                      >
                        ${Number(v) / 1000}k
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-5 border-t border-[#E5E7EB] space-y-2.5 text-[15px]">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Execution price</span>
                  <span className="font-medium text-[#0F172A]">
                    Final clearing rate
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Priority</span>
                  <span className="font-medium text-[#047857]">
                    Filled ahead of competitive bids
                  </span>
                </div>
              </div>

              {renderPrimaryCta(
                "Submit Non-Competitive Bid",
                handleSubmitNonComp,
                Boolean(nonCompParParsed && nonCompParParsed > 0n)
              )}
            </div>
          )}

          {/* Quiet Footer Row */}
          <div className="pt-4 border-t border-[#E5E7EB] space-y-3">
            <div className="flex items-center justify-between gap-2 text-sm text-[#64748B]">
              <span>Encrypted locally before sending</span>
              <button
                type="button"
                onClick={() => setShowDetails((s) => !s)}
                className="text-[#334155] hover:text-[#162B4D] font-medium shrink-0"
              >
                {showDetails ? "Hide" : "Details"}
              </button>
            </div>

            {showDetails && (
              <p className="text-sm text-[#475569] leading-relaxed">
                Your bid rate and size are encrypted in your browser before submission. Only aggregate demand is verified at close; individual bids are visible solely to you and the designated compliance auditor.
              </p>
            )}

            {canRequestReveal && (
              <div>
                <button
                  type="button"
                  onClick={() => setShowAdminClose((v) => !v)}
                  className="w-full flex items-center justify-between text-sm text-[#64748B] hover:text-[#0F172A] pt-1"
                >
                  <span>Issuer controls</span>
                  {showAdminClose ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>
                {showAdminClose && (
                  <div className="mt-2.5 space-y-2.5">
                    <p className="text-sm text-[#475569]">
                      {nowSec >= activeOffering.closeTimestamp
                        ? "Bidding window has closed. Trigger aggregate clearing."
                        : "Early close is available to begin aggregate clearing."}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleRequestReveal()}
                      disabled={!readiness.onBscTestnet || busy}
                      className="w-full h-10 rounded-lg border border-[#162B4D] bg-white text-[#162B4D] text-sm font-medium hover:bg-[#162B4D] hover:text-white disabled:opacity-40 transition-colors"
                    >
                      Close &amp; Begin Clearing
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* MODE 2: REVEAL PENDING */}
      {isRevealPending && (
        <div className="space-y-6">
          <div>
            <h3 className="text-[18px] font-semibold text-[#0F172A]">
              Clearing Verification
            </h3>
            <p className="text-sm text-[#64748B] mt-1">
              Aggregate demand totals are ready for threshold signature verification.
            </p>
          </div>

          <div className="divide-y divide-[#E5E7EB] border-y border-[#E5E7EB] text-sm">
            <div className="py-3.5 flex items-center justify-between">
              <span className="text-[#0F172A] font-medium">Bidding window closed</span>
              <CheckCircle2 className="w-4 h-4 text-[#047857]" />
            </div>
            <div className="py-3.5 flex items-center justify-between">
              <span className="text-[#475569]">Verify aggregate totals</span>
              <span className="text-[#B45309] font-medium">Ready</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleFinalizeClearing()}
            disabled={!readiness.onBscTestnet || busy}
            className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium disabled:opacity-40 transition-colors"
          >
            {busy ? "Verifying signatures..." : "Finalize Auction Results"}
          </button>
        </div>
      )}

      {/* MODE 3: FINALIZED — Settlement & Allocation */}
      {isFinalized && (
        <div className="space-y-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-[18px] font-semibold text-[#0F172A]">
                Your Allocation
              </h3>
              <p className="text-sm text-[#64748B] mt-0.5">
                Closed {formatUtcDate(activeOffering.closeTimestamp)}
              </p>
            </div>
            <span
              className={`text-sm font-medium ${
                seriesState?.settled
                  ? "text-[#047857]"
                  : seriesState?.hasParticipated
                  ? "text-[#B45309]"
                  : "text-[#64748B]"
              }`}
            >
              {seriesState?.settled
                ? "Settled"
                : seriesState?.hasParticipated
                ? "Ready to settle"
                : readiness.isConnected
                ? "No bid placed"
                : "Not connected"}
            </span>
          </div>

          <div className="py-4 border-y border-[#E5E7EB] space-y-2.5 text-[15px]">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Clearing rate</span>
              <span className="font-num font-semibold text-[#047857]">
                {formatBpsPct(res.highRateBps, 3)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Issue price</span>
              <span
                className="font-num font-medium text-[#0F172A]"
                title={`$${formatPricePer100(res.pricePer100)} per $100 par`}
              >
                {formatShortPrice(res.pricePer100)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748B]">Annualized yield</span>
              <span className="font-num text-[#334155]">
                {formatMilliPct(res.investmentRateMilliPct)}
              </span>
            </div>
          </div>

          {!readiness.isConnected ? (
            <button
              type="button"
              onClick={readiness.connectWallet}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Wallet className="w-4 h-4" />
              Connect Wallet
            </button>
          ) : !seriesState?.settled ? (
            <button
              type="button"
              onClick={() => void handleSettleTender()}
              disabled={
                !readiness.onBscTestnet || !seriesState?.hasParticipated || busy
              }
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium disabled:opacity-40 transition-colors"
            >
              {seriesState?.hasParticipated
                ? busy
                  ? "Settling allocation..."
                  : "Settle Allocation"
                : "No bid placed for this series"}
            </button>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 text-[15px]">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Note allocation</span>
                  <span className="font-num font-semibold text-[#0F172A]">
                    {decryptedReceipt
                      ? formatUsd(decryptedReceipt.wonPar, 2)
                      : "Encrypted"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Refund due</span>
                  <span className="font-num font-semibold text-[#047857]">
                    {decryptedReceipt
                      ? `${formatUsd(decryptedReceipt.refund, 2)} cUSDC`
                      : "Encrypted"}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDecryptReceipt()}
                disabled={!readiness.onBscTestnet || busy}
                className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Unlock className="w-4 h-4" />
                {busy
                  ? "Revealing..."
                  : readiness.hasPermit
                  ? "Reveal Allocation"
                  : "Permit & Reveal Allocation"}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenFinancing}
            className="w-full h-11 rounded-lg border border-[#CBD5E1] bg-white hover:border-[#162B4D] px-4 text-[15px] font-medium text-[#0F172A] transition-colors inline-flex items-center justify-between"
          >
            <span>Finance via Overnight Repo</span>
            <ArrowRight className="w-4 h-4 text-[#64748B]" />
          </button>

          {/* Maturity 1:1 Par Redemption */}
          {(() => {
            const isMature = nowSec >= activeOffering.maturityTimestamp;
            const reserveFunded = !isZeroHandle(
              activeOffering.redemptionReserveHandle
            );
            const redeemParsed = parseUsdInput(redeemAmountStr);
            return (
              <div className="pt-5 border-t border-[#E5E7EB] space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-[15px] font-semibold text-[#0F172A]">
                      Maturity Redemption (1:1 Par)
                    </h4>
                    <p className="text-sm text-[#64748B] mt-0.5">
                      Matures {formatUtcDate(activeOffering.maturityTimestamp)} ·{" "}
                      <span
                        className={
                          reserveFunded ? "text-[#047857] font-medium" : ""
                        }
                      >
                        {reserveFunded ? "Reserve funded" : "Reserve pending"}
                      </span>
                    </p>
                  </div>
                </div>

                {isMature ? (
                  <div className="space-y-3">
                    <div className="field-input flex items-center px-4 h-11">
                      <span className="font-num text-base text-[#64748B]">$</span>
                      <input
                        type="text"
                        value={redeemAmountStr}
                        onChange={(e) => setRedeemAmountStr(e.target.value)}
                        placeholder="100000"
                        className="w-full bg-transparent px-2 font-num text-[16px] font-medium text-[#0F172A] focus:outline-none"
                      />
                      <span className="text-sm text-[#64748B] shrink-0">
                        {activeOffering.symbol}
                      </span>
                    </div>
                    {!readiness.isConnected ? (
                      <button
                        type="button"
                        onClick={readiness.connectWallet}
                        className="w-full h-11 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[15px] font-medium transition-colors"
                      >
                        Connect Wallet to Redeem
                      </button>
                    ) : !readiness.isBondOperator ? (
                      <button
                        type="button"
                        onClick={() => void readiness.handleAuthorizeOperators()}
                        disabled={readiness.opBusy}
                        className="w-full h-11 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[15px] font-medium disabled:opacity-40 transition-colors"
                      >
                        {readiness.opBusy
                          ? "Authorizing note access..."
                          : "Authorize Note Access"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRedeemAtMaturity()}
                        disabled={
                          !readiness.onBscTestnet ||
                          busy ||
                          !redeemParsed ||
                          redeemParsed <= 0n
                        }
                        className="w-full h-11 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[15px] font-medium disabled:opacity-40 transition-colors"
                      >
                        {busy
                          ? "Redeeming notes..."
                          : "Redeem Notes for cUSDC (1:1)"}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-[#64748B]">
                    Redeemable 1:1 par upon maturity.
                  </p>
                )}

                {isOwner && readiness.onBscTestnet && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => setShowFundReserve((v) => !v)}
                      className="w-full flex items-center justify-between text-sm text-[#64748B] hover:text-[#0F172A] py-1"
                    >
                      <span>Fund Redemption Reserve (Issuer)</span>
                      {showFundReserve ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                    {showFundReserve && (
                      <div className="mt-2 space-y-2.5">
                        <div className="field-input flex items-center px-3.5 h-10">
                          <span className="font-num text-sm text-[#64748B]">$</span>
                          <input
                            type="text"
                            value={reserveAmountStr}
                            onChange={(e) => setReserveAmountStr(e.target.value)}
                            className="w-full bg-transparent px-2 font-num text-sm text-[#0F172A] focus:outline-none"
                          />
                          <span className="text-sm text-[#64748B]">cUSDC</span>
                        </div>
                        {!readiness.isSettlementOperator ? (
                          <button
                            type="button"
                            onClick={() => void readiness.handleAuthorizeOperators()}
                            disabled={readiness.opBusy}
                            className="w-full h-10 rounded-lg border border-[#162B4D] bg-white text-[#162B4D] text-sm font-medium hover:bg-[#162B4D] hover:text-white disabled:opacity-40 transition-colors"
                          >
                            {readiness.opBusy
                              ? "Authorizing..."
                              : "Authorize cUSDC Access"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleFundRedemptionReserve()}
                            disabled={busy}
                            className="w-full h-10 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-sm font-medium disabled:opacity-40 transition-colors"
                          >
                            {busy ? "Depositing reserve..." : "Deposit Reserve"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Action Feedback */}
      {(statusMsg || errorMsg) && (
        <div
          className={`rounded-lg p-3.5 text-sm space-y-1 ${
            errorMsg
              ? "bg-[#FEF2F2] text-[#991B1B]"
              : "bg-[#ECFDF5] text-[#047857]"
          }`}
        >
          <div className="flex items-start gap-2 break-words">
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
              View transaction
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
