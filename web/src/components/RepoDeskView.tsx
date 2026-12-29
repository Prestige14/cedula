import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  EyeOff,
  KeyRound,
  Landmark,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wallet,
} from "lucide-react";
import { useEncrypt, useZamaSDK } from "@zama-fhe/react-sdk";
import type { Hex } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import type {
  OfferingView,
  RepoPositionView,
} from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { CEDULA_DESK_ABI } from "../lib/abis.ts";
import { BSC_TESTNET_CHAIN_ID, bscScanTx, CONTRACTS } from "../lib/contracts.ts";
import {
  computeRepoPreview,
  computeTickMetrics,
  formatBpsPct,
  formatHandle,
  formatPricePer100,
  formatUsd,
  formatUtcDate,
  isZeroHandle,
  lookupClearBigInt,
  parseUsdInput,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

interface RepoDeskViewProps {
  offerings: OfferingView[];
  activeOffering?: OfferingView;
  repoPoolHandle?: Hex;
  repoPositions: RepoPositionView[];
  readiness: DeskReadinessController;
  onSelectSeries: (seriesId: bigint) => void;
  onRefresh: () => void;
}

export function RepoDeskView({
  offerings,
  activeOffering,
  repoPoolHandle,
  repoPositions,
  readiness,
  onSelectSeries,
  onRefresh,
}: RepoDeskViewProps) {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
  const sdk = useZamaSDK();
  const encryptMutation = useEncrypt();

  const [repoAmountStr, setRepoAmountStr] = useState("100000");
  const [repoDays, setRepoDays] = useState(1);
  const [poolFundStr, setPoolFundStr] = useState("200000");
  const [showFundPool, setShowFundPool] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  const [decryptedRepos, setDecryptedRepos] = useState<
    Record<
      string,
      { pledgedPar: bigint; purchasePrice: bigint; repurchasePrice: bigint }
    >
  >({});

  useEffect(() => {
    setDecryptedRepos({});
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  const userRepos = useMemo(
    () =>
      readiness.address
        ? repoPositions.filter(
            (p) =>
              p.borrower.toLowerCase() === readiness.address!.toLowerCase()
          )
        : [],
    [repoPositions, readiness.address]
  );

  if (!activeOffering) {
    return (
      <div className="desk-card p-10 text-center font-mono text-xs text-[#64748B]">
        No offerings available for GMRA repo financing.
      </div>
    );
  }

  const isFinalized = activeOffering.phase === "Finalized";
  const repoParParsed = parseUsdInput(repoAmountStr);

  const defaultMetrics = computeTickMetrics(
    activeOffering.baseRateBps,
    activeOffering.termDays
  );
  const clearingPricePer100 =
    isFinalized && activeOffering.clearingResults.pricePer100 > 0n
      ? activeOffering.clearingResults.pricePer100
      : defaultMetrics.pricePer100;

  const repoPreview =
    repoParParsed && repoParParsed > 0n
      ? computeRepoPreview(
          repoParParsed,
          clearingPricePer100,
          activeOffering.repoHaircutBps,
          activeOffering.repoRateBps,
          repoDays
        )
      : null;

  const maxLtvPct = (100 - activeOffering.repoHaircutBps / 100).toFixed(2);

  async function handleOpenRepo() {
    if (
      !readiness.address ||
      !walletClient ||
      !publicClient ||
      !repoParParsed ||
      repoParParsed <= 0n
    ) {
      return;
    }
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(
        `Encrypting collateral par ${formatUsd(repoParParsed, 2)} cBOND...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: repoParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });
      setStatusMsg(`Opening ${repoDays}-day confidential GMRA repo...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "openRepo",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
          repoDays,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg(
        "Overnight repo opened. Collateral sealed in escrow & cUSDC disbursed."
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "openRepo failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFundRepoPool() {
    const parsed = parseUsdInput(poolFundStr);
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
      setStatusMsg(
        `Encrypting ${formatUsd(parsed, 2)} cUSDC repo pool deposit...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: parsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "fundRepoPool",
        args: [enc.encryptedValues[0] as Hex, enc.inputProof],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Repo liquidity pool funded.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "fundRepoPool failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecryptRepo(pos: RepoPositionView) {
    setErrorMsg(null);
    setBusy(true);
    try {
      await readiness.ensurePermit((msg) => setStatusMsg(msg));
      const inputs = [pos.pledgedPar, pos.purchasePrice, pos.repurchasePrice]
        .filter((h) => !isZeroHandle(h))
        .map((encryptedValue) => ({
          encryptedValue,
          contractAddress: CONTRACTS.cedulaDesk,
        }));
      if (inputs.length === 0) {
        setDecryptedRepos((prev) => ({
          ...prev,
          [pos.repoId.toString()]: {
            pledgedPar: 0n,
            purchasePrice: 0n,
            repurchasePrice: 0n,
          },
        }));
        return;
      }
      const clearMap = await withRelayerBackoff(
        `Decrypting Repo #${pos.repoId.toString()}`,
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 90_000 }
      );
      setDecryptedRepos((prev) => ({
        ...prev,
        [pos.repoId.toString()]: {
          pledgedPar: lookupClearBigInt(
            clearMap as Record<string, unknown>,
            pos.pledgedPar
          ),
          purchasePrice: lookupClearBigInt(
            clearMap as Record<string, unknown>,
            pos.purchasePrice
          ),
          repurchasePrice: lookupClearBigInt(
            clearMap as Record<string, unknown>,
            pos.repurchasePrice
          ),
        },
      }));
      setStatusMsg(`Repo #${pos.repoId.toString()} position decrypted locally.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to decrypt repo position."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRepayRepo(repoId: bigint) {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Repaying Repo #${repoId.toString()} homomorphically...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "repayRepo",
        args: [repoId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecryptedRepos((prev) => {
        const next = { ...prev };
        delete next[repoId.toString()];
        return next;
      });
      setStatusMsg(
        `Repo #${repoId.toString()} repayment processed. Collateral returned.`
      );
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "repayRepo failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7/12: Eligible Collateral Series, GMRA Terms & Active Positions */}
      <div className="lg:col-span-7 space-y-4">
        {/* Eligible Collateral Strip */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-mono uppercase tracking-[0.07em] text-[#64748B]">
              Collateral Series Selector
            </span>
            <span className="font-mono text-[10px] text-[#64748B]">
              Liquidity Pool: {formatHandle(repoPoolHandle)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {offerings.map((off) => {
              const active = off.seriesId === activeOffering.seriesId;
              const eligible = off.phase === "Finalized";
              return (
                <button
                  key={off.seriesId.toString()}
                  type="button"
                  onClick={() => onSelectSeries(off.seriesId)}
                  className={`rounded-[6px] px-4 py-3 text-left border transition-all ${
                    active
                      ? "bg-[#0F172A] text-white border-[#0F172A]"
                      : "bg-white text-[#0F172A] border-[#E4E5EA] hover:border-[#94A3B8]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">
                      #{off.seriesId.toString()} · {off.symbol}
                    </span>
                    <span className={eligible ? "badge-verified" : "badge-neutral"}>
                      {eligible ? "Repo Eligible" : off.phase}
                    </span>
                  </div>
                  <div
                    className={`font-num text-[11px] mt-1.5 flex items-center justify-between ${
                      active ? "text-[#CBD5E1]" : "text-[#64748B]"
                    }`}
                  >
                    <span>{formatBpsPct(off.repoRateBps, 2)} Act/360</span>
                    <span>{formatBpsPct(off.repoHaircutBps, 2)} Haircut</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* GMRA Facility Overview Card */}
        <div className="desk-card overflow-hidden">
          <div className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E4E5EA]">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.09em] text-[#64748B]">
                  ICMA GMRA Confidential Securities Financing
                </div>
                <h2 className="font-serif text-[22px] font-semibold text-[#0F172A] mt-1">
                  Overnight &amp; Term Repo Facility
                </h2>
              </div>
              <span className={isFinalized ? "badge-verified py-1 px-2" : "badge-sealed py-1 px-2"}>
                {isFinalized ? (
                  <>
                    <ShieldCheck className="w-3 h-3" />
                    Collateral Active
                  </>
                ) : (
                  <>
                    <Lock className="w-3 h-3" />
                    Awaiting Clearing
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
              <div>
                <div className="text-[10px] font-mono uppercase text-[#64748B]">
                  Repo Rate
                </div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-1">
                  {formatBpsPct(activeOffering.repoRateBps, 2)}
                </div>
                <div className="font-num text-[11px] text-[#64748B]">Actual/360</div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-[#64748B]">
                  GMRA Haircut
                </div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-1">
                  {formatBpsPct(activeOffering.repoHaircutBps, 2)}
                </div>
                <div className="font-num text-[11px] text-[#64748B]">
                  Max LTV {maxLtvPct}%
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-[#64748B]">
                  Mark Price / $100
                </div>
                <div className="font-num text-lg font-semibold text-[#065F46] mt-1">
                  {formatPricePer100(clearingPricePer100)}
                </div>
                <div className="font-num text-[11px] text-[#64748B]">
                  {isFinalized ? "KMS Clearing Mark" : "Indicative Base"}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-mono uppercase text-[#64748B]">
                  Your Positions
                </div>
                <div className="font-num text-lg font-semibold text-[#0F172A] mt-1">
                  {userRepos.filter((r) => r.active).length} Active
                </div>
                <div className="font-num text-[11px] text-[#64748B]">
                  {userRepos.length} Total
                </div>
              </div>
            </div>
          </div>

          {/* Inline Liquidity Pool Funding Bar */}
          <div className="bg-[#FAF9F6] border-t border-[#E4E5EA] px-5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[#475569]">
                Provide confidential <code className="font-mono text-[10px]">cUSDC</code> liquidity to back overnight repo disbursements.
              </span>
              <button
                type="button"
                onClick={() => setShowFundPool((s) => !s)}
                className="inline-flex items-center gap-1 rounded-[4px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#0F172A] transition-colors"
              >
                <Plus className="w-3 h-3" />
                {showFundPool ? "Hide Pool Form" : "Fund Repo Pool"}
              </button>
            </div>
            {showFundPool && (
              <div className="mt-3 flex flex-col sm:flex-row gap-2">
                <div className="desk-input flex items-center px-3 flex-1">
                  <span className="font-num text-xs text-[#64748B]">$</span>
                  <input
                    type="text"
                    value={poolFundStr}
                    onChange={(e) => setPoolFundStr(e.target.value)}
                    className="w-full bg-transparent px-2 py-1.5 font-num text-xs text-[#0F172A] focus:outline-none"
                  />
                  <span className="font-mono text-[10px] text-[#64748B]">cUSDC</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleFundRepoPool()}
                  disabled={!readiness.onBscTestnet || busy}
                  className="rounded-[4px] bg-[#0F172A] text-white px-4 py-1.5 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                >
                  Encrypt &amp; Fund Pool
                </button>
              </div>
            )}
          </div>
        </div>

        {/* User Confidential Repo Positions */}
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E5EA] bg-[#FAF9F6] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0F172A]">
                Your Confidential Repo Positions ({userRepos.length})
              </h3>
              <p className="text-[11px] text-[#64748B] mt-0.5">
                Collateral par, cash disbursed, and repurchase totals stay encrypted on-chain.
              </p>
            </div>
          </div>

          <div className="p-5">
            {userRepos.length === 0 ? (
              <div className="desk-subcard p-6 text-center space-y-1">
                <p className="text-xs font-medium text-[#0F172A]">
                  {readiness.isConnected
                    ? "No repo positions for connected wallet"
                    : "Connect wallet to inspect your confidential repo positions"}
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Pledge settled <code className="font-mono text-[10px]">cBOND</code> notes on the right to borrow{" "}
                  <code className="font-mono text-[10px]">cUSDC</code> against a{" "}
                  {formatBpsPct(activeOffering.repoHaircutBps, 2)} haircut.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {userRepos.map((pos) => {
                  const dec = decryptedRepos[pos.repoId.toString()];
                  return (
                    <div
                      key={pos.repoId.toString()}
                      className="desk-subcard p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E4E5EA]">
                        <div>
                          <span className="font-mono text-xs font-semibold text-[#0F172A]">
                            Repo #{pos.repoId.toString()} · Series #
                            {pos.seriesId.toString()} ({pos.repoDays}d)
                          </span>
                          <div className="font-num text-[10px] text-[#64748B] mt-0.5">
                            Maturity: {formatUtcDate(pos.maturityTimestamp)}
                          </div>
                        </div>
                        <span
                          className={pos.active ? "badge-verified" : "badge-neutral"}
                        >
                          {pos.active ? "Active" : "Closed"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                            Collateral Pledged
                          </span>
                          <span className="font-num font-medium text-[#0F172A]">
                            {dec
                              ? `${formatUsd(dec.pledgedPar, 4)} cBOND`
                              : formatHandle(pos.pledgedPar)}
                          </span>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                            Purchase (Cash Out)
                          </span>
                          <span className="font-num font-medium text-[#065F46]">
                            {dec
                              ? `${formatUsd(dec.purchasePrice, 4)} cUSDC`
                              : formatHandle(pos.purchasePrice)}
                          </span>
                        </div>
                        <div>
                          <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                            Repurchase Due
                          </span>
                          <span className="font-num font-semibold text-[#0F172A]">
                            {dec
                              ? `${formatUsd(dec.repurchasePrice, 4)} cUSDC`
                              : formatHandle(pos.repurchasePrice)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleDecryptRepo(pos)}
                          disabled={!readiness.onBscTestnet || busy}
                          className="flex-1 rounded-[4px] border border-[#CBD5E1] bg-white py-1.5 px-3 text-[11px] font-medium text-[#0F172A] hover:border-[#0F172A] inline-flex items-center justify-center gap-1.5"
                        >
                          <Unlock className="w-3 h-3" />
                          {readiness.hasPermit ? "Decrypt Position" : "Permit & Decrypt"}
                        </button>
                        {pos.active && (
                          <button
                            type="button"
                            onClick={() => void handleRepayRepo(pos.repoId)}
                            disabled={!readiness.onBscTestnet || busy}
                            className="flex-1 rounded-[4px] bg-[#0F172A] text-white py-1.5 px-3 text-[11px] font-medium hover:bg-[#1E293B] disabled:opacity-40"
                          >
                            Repay Repo &amp; Release cBOND
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right 5/12: Sticky Confidential Repo Execution Ticket */}
      <div className="lg:col-span-5 lg:sticky lg:top-20">
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E5EA] bg-[#FAF9F6] flex items-center justify-between">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                Repo Borrow Ticket · #{activeOffering.seriesId.toString()}
              </div>
              <h3 className="text-sm font-semibold text-[#0F172A] mt-0.5">
                Pledge {activeOffering.symbol} for cUSDC
              </h3>
            </div>
            <span className="badge-neutral">
              {formatBpsPct(activeOffering.repoHaircutBps, 2)} HC
            </span>
          </div>

          <div className="p-5 space-y-4">
            {!isFinalized && (
              <div className="rounded-[4px] p-3 border border-[#FDE68A] bg-[#FFFBEB] text-[11px] text-[#92400E]">
                Repo financing unlocks after clearing finalizes. Select a{" "}
                <strong>Repo Eligible</strong> finalized series (e.g., Series #1) on the left.
              </div>
            )}

            {/* Collateral Input */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                  Collateral Par Amount
                </label>
                <span className="font-num text-[10px] text-[#64748B]">
                  {readiness.decryptedBalances.bond !== null
                    ? `Bal: ${formatUsd(readiness.decryptedBalances.bond, 2)}`
                    : "Encrypted cBOND"}
                </span>
              </div>
              <div className="desk-input flex items-center px-3">
                <span className="font-num text-sm text-[#64748B]">$</span>
                <input
                  type="text"
                  value={repoAmountStr}
                  onChange={(e) => setRepoAmountStr(e.target.value)}
                  disabled={!isFinalized}
                  placeholder="100000"
                  className="w-full bg-transparent px-2 py-2.5 font-num text-sm font-medium text-[#0F172A] focus:outline-none"
                />
                <span className="font-mono text-[10px] text-[#64748B] bg-[#FAF9F6] border border-[#E4E5EA] rounded-[3px] px-1.5 py-0.5 shrink-0">
                  {activeOffering.symbol}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {["50000", "100000", "250000"].map((val) => {
                  const isMatch = repoAmountStr.replace(/[,_\s$]/g, "") === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRepoAmountStr(val)}
                      disabled={!isFinalized}
                      className={`rounded-[4px] border py-1 text-[10px] font-mono transition-colors disabled:opacity-40 ${
                        isMatch
                          ? "border-[#0F172A] bg-[#0F172A] text-white"
                          : "border-[#E4E5EA] bg-[#FAF9F6] text-[#334155] hover:border-[#0F172A]"
                      }`}
                    >
                      ${Number(val) / 1000}k
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Term Segmented Pills */}
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B] mb-1.5">
                Repurchase Term (Act/360)
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { days: 1, label: "1D O/N" },
                  { days: 7, label: "7D" },
                  { days: 14, label: "14D" },
                  { days: 30, label: "30D" },
                ].map((opt) => (
                  <button
                    key={opt.days}
                    type="button"
                    onClick={() => setRepoDays(opt.days)}
                    disabled={!isFinalized}
                    className={`rounded-[4px] border py-2 text-[11px] font-mono font-medium transition-colors disabled:opacity-40 ${
                      repoDays === opt.days
                        ? "border-[#0F172A] bg-[#0F172A] text-white"
                        : "border-[#E4E5EA] bg-white text-[#334155] hover:border-[#0F172A]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* GMRA Valuation Receipt */}
            {repoPreview && (
              <div className="desk-subcard divide-y divide-[#E4E5EA] text-xs">
                <div className="p-3.5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Collateral Market Value</span>
                    <span className="font-num text-[#334155]">
                      {formatUsd(repoPreview.marketValue, 2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">
                      Purchase Price (post {formatBpsPct(activeOffering.repoHaircutBps, 2)} HC)
                    </span>
                    <span className="font-num font-semibold text-[#065F46]">
                      {formatUsd(repoPreview.purchasePrice, 6)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">
                      Interest ({formatBpsPct(activeOffering.repoRateBps, 2)} · {repoDays}d)
                    </span>
                    <span className="font-num text-[#334155]">
                      {formatUsd(repoPreview.repoInterest, 6)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[#E4E5EA] pt-2 font-semibold">
                    <span className="text-[#0F172A]">Repurchase Price</span>
                    <span className="font-num text-[#0F172A]">
                      {formatUsd(repoPreview.repurchasePrice, 6)}
                    </span>
                  </div>
                </div>
                <div className="px-3.5 py-2.5 bg-white/60 flex items-center justify-between text-[10px] font-mono text-[#64748B]">
                  <span className="inline-flex items-center gap-1.5 text-[#334155]">
                    <EyeOff className="w-3 h-3 text-[#92400E]" />
                    Encrypted: <strong className="font-medium">Collateral &amp; Cash</strong>
                  </span>
                  <span>ERC-7984 Escrow</span>
                </div>
              </div>
            )}

            {/* Smart Contextual CTA */}
            {!readiness.isConnected ? (
              <button
                type="button"
                onClick={readiness.connectWallet}
                disabled={readiness.isConnecting}
                className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Wallet to Open Repo
              </button>
            ) : !readiness.onBscTestnet ? (
              <button
                type="button"
                onClick={readiness.switchToBscTestnet}
                disabled={readiness.isSwitching}
                className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B]"
              >
                Switch to BSC Testnet (97)
              </button>
            ) : !readiness.allOperatorsReady && isFinalized ? (
              <button
                type="button"
                onClick={() => void readiness.handleAuthorizeOperators()}
                disabled={readiness.opBusy}
                className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {readiness.opBusy
                  ? "Authorizing Operators..."
                  : "Authorize cUSDC & cBOND Operators"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleOpenRepo()}
                disabled={
                  !isFinalized || busy || !repoParParsed || repoParParsed <= 0n
                }
                className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <Landmark className="w-3.5 h-3.5" />
                {busy ? "Encrypting & Opening Repo..." : "Encrypt & Open Repo Position"}
              </button>
            )}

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
      </div>
    </div>
  );
}
