import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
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

  const eligibleOfferings = useMemo(
    () => offerings.filter((o) => o.phase === "Finalized"),
    [offerings]
  );

  const selectedRepoOffering =
    (activeOffering?.phase === "Finalized" ? activeOffering : undefined) ??
    eligibleOfferings[0];

  useEffect(() => {
    setDecryptedRepos({});
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, [readiness.address, readiness.chainId, selectedRepoOffering?.seriesId]);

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

  if (!selectedRepoOffering) {
    return (
      <div className="desk-card p-10 text-center space-y-2">
        <h2 className="font-serif text-xl font-semibold text-[#0F172A]">
          No settled collateral series yet
        </h2>
        <p className="text-xs text-[#64748B]">
          Open auctions become eligible for confidential overnight repo financing once cleared.
        </p>
      </div>
    );
  }

  const repoParParsed = parseUsdInput(repoAmountStr);
  const defaultMetrics = computeTickMetrics(
    selectedRepoOffering.baseRateBps,
    selectedRepoOffering.termDays
  );
  const clearingPricePer100 =
    selectedRepoOffering.clearingResults.pricePer100 > 0n
      ? selectedRepoOffering.clearingResults.pricePer100
      : defaultMetrics.pricePer100;

  const repoPreview =
    repoParParsed && repoParParsed > 0n
      ? computeRepoPreview(
          repoParParsed,
          clearingPricePer100,
          selectedRepoOffering.repoHaircutBps,
          selectedRepoOffering.repoRateBps,
          repoDays
        )
      : null;

  const maxLtvPct = (100 - selectedRepoOffering.repoHaircutBps / 100).toFixed(2);
  const poolActive = Boolean(repoPoolHandle && !isZeroHandle(repoPoolHandle));
  const pendingOpenCount = offerings.filter((o) => o.phase !== "Finalized").length;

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
        `Encrypting collateral amount (${formatUsd(repoParParsed, 0)})...`
      );
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: repoParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: readiness.address,
      });
      setStatusMsg(`Opening ${repoDays}-day confidential repo...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "openRepo",
        args: [
          selectedRepoOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
          repoDays,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Repo opened. Collateral pledged & cUSDC disbursed.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to open repo.");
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
      setStatusMsg(`Encrypting ${formatUsd(parsed, 0)} reserve deposit...`);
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
      setStatusMsg("Repo liquidity reserve funded.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to fund pool.");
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
      setStatusMsg(`Repo #${pos.repoId.toString()} details revealed locally.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reveal repo details."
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
      setStatusMsg(`Repaying Repo #${repoId.toString()}...`);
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
      setStatusMsg(`Repo #${repoId.toString()} repaid and collateral released.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to repay repo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7/12: Unified Repo Overview & Positions */}
      <div className="lg:col-span-7 space-y-4">
        <div className="desk-card overflow-hidden">
          <div className="px-5 pt-4 pb-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex flex-wrap items-center gap-1.5">
                {eligibleOfferings.map((off) => {
                  const active = off.seriesId === selectedRepoOffering.seriesId;
                  return (
                    <button
                      key={off.seriesId.toString()}
                      type="button"
                      onClick={() => onSelectSeries(off.seriesId)}
                      className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium border transition-none ${
                        active
                          ? "bg-[#0F172A] text-white border-[#0F172A]"
                          : "bg-[#FAF9F6] text-[#334155] border-[#E4E5EA] hover:border-[#94A3B8]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          active ? "bg-[#34D399]" : "bg-[#065F46]"
                        }`}
                      />
                      <span className="font-num">{off.symbol}</span>
                      <span className={active ? "text-[#CBD5E1]" : "text-[#64748B]"}>
                        Eligible
                      </span>
                    </button>
                  );
                })}
              </div>

              <span className="badge-verified">
                <ShieldCheck className="w-3 h-3" />
                {poolActive ? "Liquidity pool active" : "Awaiting pool liquidity"}
              </span>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="font-serif text-[26px] font-semibold text-[#0F172A] leading-tight tracking-tight">
                  Overnight &amp; Term Repo Facility
                </h1>
                <p className="text-xs text-[#64748B] mt-1">
                  Borrow confidential cUSDC against settled discount notes under ICMA GMRA Actual/360 terms.
                  {pendingOpenCount > 0 && (
                    <span>
                      {" "}
                      Open auctions ({pendingOpenCount}) become eligible after clearing.
                    </span>
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[#E4E5EA] divide-y sm:divide-y-0 sm:divide-x divide-[#E4E5EA] bg-[#FAF9F6]/60">
            <div className="px-5 py-3.5">
              <div className="text-xs font-medium text-[#64748B]">Repo rate</div>
              <div className="font-num text-[17px] font-semibold text-[#0F172A] mt-1">
                {formatBpsPct(selectedRepoOffering.repoRateBps, 2)}
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">Actual/360 basis</div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-xs font-medium text-[#64748B]">Haircut</div>
              <div className="font-num text-[17px] font-semibold text-[#0F172A] mt-1">
                {formatBpsPct(selectedRepoOffering.repoHaircutBps, 2)}
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                Max LTV <span className="font-num">{maxLtvPct}%</span>
              </div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-xs font-medium text-[#64748B]">Mark price / $100</div>
              <div className="font-num text-[17px] font-semibold text-[#065F46] mt-1">
                ${formatPricePer100(clearingPricePer100)}
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">Cleared mark</div>
            </div>
            <div className="px-5 py-3.5">
              <div className="text-xs font-medium text-[#64748B]">Your positions</div>
              <div className="font-num text-[17px] font-semibold text-[#0F172A] mt-1">
                {userRepos.filter((r) => r.active).length} Active
              </div>
              <div className="text-[11px] text-[#64748B] mt-0.5">
                {userRepos.length} total recorded
              </div>
            </div>
          </div>

          <div className="px-5 py-3 border-t border-[#E4E5EA] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#64748B]">
                Liquidity pool: <strong className="font-medium text-[#0F172A]">Active · Shielded Reserve</strong>
              </span>
              <button
                type="button"
                onClick={() => setShowFundPool((s) => !s)}
                className="inline-flex items-center gap-1 rounded-[5px] border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:border-[#0F172A] transition-colors"
              >
                <Plus className="w-3 h-3" />
                {showFundPool ? "Close" : "Supply Liquidity"}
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
                    className="w-full bg-transparent px-2 py-2 font-num text-xs text-[#0F172A] focus:outline-none"
                  />
                  <span className="text-xs text-[#64748B]">cUSDC</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleFundRepoPool()}
                  disabled={!readiness.onBscTestnet || busy}
                  className="rounded-[6px] bg-[#0F172A] text-white px-4 py-2 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                >
                  Deposit to Reserve
                </button>
              </div>
            )}
          </div>
        </div>

        {/* User Positions */}
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E5EA] flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#0F172A]">
              Your repo positions ({userRepos.length})
            </h2>
            <span className="text-xs text-[#64748B]">Collateral &amp; cash shielded</span>
          </div>

          <div className="p-5">
            {userRepos.length === 0 ? (
              <div className="rounded-[6px] bg-[#FAF9F6] border border-[#E4E5EA] p-6 text-center space-y-1">
                <p className="text-xs font-medium text-[#0F172A]">
                  {readiness.isConnected
                    ? "No repo positions for connected wallet"
                    : "Connect wallet to view your confidential repo positions"}
                </p>
                <p className="text-xs text-[#64748B]">
                  Pledge settled {selectedRepoOffering.symbol} notes on the right to borrow cUSDC.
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
                          <span className="text-xs font-semibold text-[#0F172A]">
                            Repo #{pos.repoId.toString()} · Series #
                            {pos.seriesId.toString()} ({pos.repoDays}d)
                          </span>
                          <div className="text-[11px] text-[#64748B] mt-0.5 font-num">
                            Maturity: {formatUtcDate(pos.maturityTimestamp)}
                          </div>
                        </div>
                        <span className={pos.active ? "badge-verified" : "badge-neutral"}>
                          {pos.active ? "Active" : "Closed"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <span className="text-[#64748B] block">Collateral pledged</span>
                          <span className="font-num font-medium text-[#0F172A]">
                            {dec ? `${formatUsd(dec.pledgedPar, 2)} cBOND` : "Sealed"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#64748B] block">Cash received</span>
                          <span className="font-num font-medium text-[#065F46]">
                            {dec ? `${formatUsd(dec.purchasePrice, 2)} cUSDC` : "Sealed"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#64748B] block">Repurchase due</span>
                          <span className="font-num font-semibold text-[#0F172A]">
                            {dec ? `${formatUsd(dec.repurchasePrice, 2)} cUSDC` : "Sealed"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleDecryptRepo(pos)}
                          disabled={!readiness.onBscTestnet || busy}
                          className="flex-1 rounded-[6px] border border-[#CBD5E1] bg-white py-2 px-3 text-xs font-medium text-[#0F172A] hover:border-[#0F172A] inline-flex items-center justify-center gap-1.5"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          {readiness.hasPermit ? "Reveal Details" : "Permit & Reveal"}
                        </button>
                        {pos.active && (
                          <button
                            type="button"
                            onClick={() => void handleRepayRepo(pos.repoId)}
                            disabled={!readiness.onBscTestnet || busy}
                            className="flex-1 rounded-[6px] bg-[#0F172A] text-white py-2 px-3 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                          >
                            Repay &amp; Release Collateral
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

      {/* Right 5/12: Sticky Borrow Ticket */}
      <div className="lg:col-span-5 lg:sticky lg:top-20">
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E5EA] flex items-center justify-between">
            <div>
              <div className="text-xs text-[#64748B]">Borrow cash</div>
              <h3 className="text-sm font-semibold text-[#0F172A] mt-0.5">
                Pledge {selectedRepoOffering.symbol} for cUSDC
              </h3>
            </div>
            <span className="badge-neutral">
              {formatBpsPct(selectedRepoOffering.repoHaircutBps, 2)} haircut
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#475569]">
                  Collateral amount (par)
                </label>
                <span className="text-[11px] text-[#64748B]">
                  {readiness.decryptedBalances.bond !== null
                    ? `Balance: ${formatUsd(readiness.decryptedBalances.bond, 2)}`
                    : "Balance sealed"}
                </span>
              </div>
              <div className="desk-input flex items-center px-3.5">
                <span className="font-num text-base text-[#64748B]">$</span>
                <input
                  type="text"
                  value={repoAmountStr}
                  onChange={(e) => setRepoAmountStr(e.target.value)}
                  placeholder="100000"
                  className="w-full bg-transparent px-2 py-3 font-num text-base font-medium text-[#0F172A] focus:outline-none"
                />
                <span className="text-xs font-medium text-[#475569] bg-[#F1F5F9] rounded-full px-2.5 py-1 shrink-0">
                  {selectedRepoOffering.symbol}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {["50000", "100000", "250000"].map((val) => {
                  const active = repoAmountStr.replace(/[,_\s$]/g, "") === val;
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRepoAmountStr(val)}
                      className={`rounded-[5px] border py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-[#0F172A] bg-[#0F172A] text-white"
                          : "border-[#E4E5EA] bg-[#FAF9F6] text-[#475569] hover:border-[#94A3B8]"
                      }`}
                    >
                      ${Number(val) / 1000}k
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#475569] mb-1.5">
                Repurchase term (Actual/360)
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
                    className={`rounded-[5px] border py-2 text-xs font-medium transition-colors ${
                      repoDays === opt.days
                        ? "border-[#0F172A] bg-[#0F172A] text-white"
                        : "border-[#E4E5EA] bg-white text-[#475569] hover:border-[#94A3B8]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {repoPreview && (
              <div className="pt-3 border-t border-[#E4E5EA] space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Collateral market value</span>
                  <span className="font-num text-[#334155]">
                    {formatUsd(repoPreview.marketValue, 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">
                    Cash received (post {formatBpsPct(selectedRepoOffering.repoHaircutBps, 2)} haircut)
                  </span>
                  <span className="font-num font-semibold text-[#065F46]">
                    {formatUsd(repoPreview.purchasePrice, 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">
                    Financing interest ({formatBpsPct(selectedRepoOffering.repoRateBps, 2)} · {repoDays}d)
                  </span>
                  <span className="font-num text-[#334155]">
                    {formatUsd(repoPreview.repoInterest, 2)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E4E5EA] pt-2 font-semibold">
                  <span className="text-[#0F172A]">Repurchase price</span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(repoPreview.repurchasePrice, 2)}
                  </span>
                </div>
              </div>
            )}

            {!readiness.isConnected ? (
              <button
                type="button"
                onClick={readiness.connectWallet}
                disabled={readiness.isConnecting}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Wallet
              </button>
            ) : !readiness.onBscTestnet ? (
              <button
                type="button"
                onClick={readiness.switchToBscTestnet}
                disabled={readiness.isSwitching}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B]"
              >
                Switch to BNB Testnet
              </button>
            ) : !readiness.allOperatorsReady ? (
              <button
                type="button"
                onClick={() => void readiness.handleAuthorizeOperators()}
                disabled={readiness.opBusy}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {readiness.opBusy
                  ? "Authorizing access..."
                  : "Authorize Desk Access"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleOpenRepo()}
                disabled={busy || !repoParParsed || repoParParsed <= 0n}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-3 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <Landmark className="w-3.5 h-3.5" />
                {busy ? "Encrypting & opening repo..." : "Open Confidential Repo"}
              </button>
            )}

            <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] pt-1">
              <Lock className="w-3 h-3 text-[#065F46] shrink-0" />
              <span>Collateral amount and cash borrowed remain encrypted on-chain.</span>
            </div>

            {(statusMsg || errorMsg) && (
              <div
                className={`rounded-[6px] p-3 border text-xs space-y-1 ${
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
        </div>
      </div>
    </div>
  );
}
