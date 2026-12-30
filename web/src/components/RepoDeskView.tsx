import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  ShieldAlert,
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
  offering: OfferingView;
  repoPoolHandle?: Hex;
  repoPositions: RepoPositionView[];
  readiness: DeskReadinessController;
  onRefresh: () => void;
}

export function RepoDeskView({
  offering,
  repoPoolHandle,
  repoPositions,
  readiness,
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
  }, [readiness.address, readiness.chainId, offering.seriesId]);

  const userRepos = useMemo(
    () =>
      readiness.address
        ? repoPositions.filter(
            (p) =>
              p.borrower.toLowerCase() === readiness.address!.toLowerCase() &&
              p.seriesId === offering.seriesId
          )
        : [],
    [repoPositions, readiness.address, offering.seriesId]
  );

  const repoParParsed = parseUsdInput(repoAmountStr);
  const defaultMetrics = computeTickMetrics(
    offering.baseRateBps,
    offering.termDays
  );
  const clearingPricePer100 =
    offering.clearingResults.pricePer100 > 0n
      ? offering.clearingResults.pricePer100
      : defaultMetrics.pricePer100;

  const repoPreview =
    repoParParsed && repoParParsed > 0n
      ? computeRepoPreview(
          repoParParsed,
          clearingPricePer100,
          offering.repoHaircutBps,
          offering.repoRateBps,
          repoDays
        )
      : null;

  const poolActive = Boolean(repoPoolHandle && !isZeroHandle(repoPoolHandle));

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
      setStatusMsg(`Opening ${repoDays}-day confidential financing...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "openRepo",
        args: [
          offering.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
          repoDays,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Financing opened. Collateral pledged and cUSDC disbursed.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to open financing."
      );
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
      setStatusMsg("Reserve liquidity funded.");
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to fund reserve."
      );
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
        `Decrypting position #${pos.repoId.toString()}`,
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
      setStatusMsg(`Position #${pos.repoId.toString()} details revealed.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to reveal details."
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
      setStatusMsg(`Repaying position #${repoId.toString()}...`);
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
      setStatusMsg(`Position #${repoId.toString()} repaid and collateral released.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to repay financing."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="py-6 space-y-8">
      {/* Flat Facility Summary */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-[16px] font-semibold text-[#0F172A]">
            Post-Settlement Overnight Financing
          </h3>
          <p className="text-sm text-[#475569] mt-1">
            Borrow confidential cUSDC against settled {offering.symbol} notes under standard Actual/360 repurchase terms.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFundPool((s) => !s)}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#162B4D] hover:underline shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showFundPool ? "Hide Reserve Deposit" : "Supply Reserve Liquidity"}
        </button>
      </div>

      {/* Inline Reserve Funding Row (collapsible) */}
      {showFundPool && (
        <div className="pb-6 border-b border-[#E5E7EB] space-y-2.5">
          <label className="block text-[13px] text-[#475569]">
            Reserve deposit amount (cUSDC)
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="field-input flex items-center px-4 h-11 flex-1">
              <span className="font-num text-sm text-[#64748B]">$</span>
              <input
                type="text"
                value={poolFundStr}
                onChange={(e) => setPoolFundStr(e.target.value)}
                className="w-full bg-transparent px-2 font-num text-sm text-[#0F172A] focus:outline-none"
              />
              <span className="text-[13px] text-[#64748B]">cUSDC</span>
            </div>
            <button
              type="button"
              onClick={() => void handleFundRepoPool()}
              disabled={!readiness.onBscTestnet || busy}
              className="rounded-lg bg-[#162B4D] text-white px-5 h-11 text-sm font-medium hover:bg-[#0F1F3A] disabled:opacity-40 transition-colors"
            >
              Deposit to Reserve
            </button>
          </div>
        </div>
      )}

      {/* Key Terms Row */}
      <div className="grid grid-cols-3 gap-6 py-5 border-y border-[#E5E7EB]">
        <div>
          <div className="text-[13px] text-[#64748B]">Repo rate</div>
          <div className="font-num text-[22px] font-semibold text-[#0F172A] mt-1 whitespace-nowrap">
            {formatBpsPct(offering.repoRateBps, 2)}
          </div>
        </div>
        <div>
          <div className="text-[13px] text-[#64748B]">Haircut</div>
          <div className="font-num text-[22px] font-semibold text-[#0F172A] mt-1 whitespace-nowrap">
            {formatBpsPct(offering.repoHaircutBps, 2)}
          </div>
        </div>
        <div>
          <div className="text-[13px] text-[#64748B]">Pool status</div>
          <div
            className={`text-[18px] font-semibold mt-1.5 whitespace-nowrap ${
              poolActive ? "text-[#047857]" : "text-[#64748B]"
            }`}
          >
            {poolActive ? "Active" : "Awaiting deposit"}
          </div>
        </div>
      </div>

      {/* Embedded Borrow Form (Flat, Zero Nested Boxes) */}
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-end">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[13px] text-[#475569]">
                Collateral par ({offering.symbol})
              </label>
              <span className="text-[13px] text-[#64748B]">
                {readiness.decryptedBalances.bond !== null
                  ? `Avail: ${formatUsd(readiness.decryptedBalances.bond, 0)}`
                  : "Balance hidden"}
              </span>
            </div>
            <div className="field-input flex items-center px-4 h-12">
              <span className="font-num text-base text-[#64748B]">$</span>
              <input
                type="text"
                value={repoAmountStr}
                onChange={(e) => setRepoAmountStr(e.target.value)}
                placeholder="100000"
                className="w-full bg-transparent px-2 font-num text-[17px] font-medium text-[#0F172A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[13px] text-[#475569] mb-2">
              Repurchase term
            </label>
            <div className="flex items-center gap-2">
              {[
                { days: 1, label: "1D" },
                { days: 7, label: "7D" },
                { days: 14, label: "14D" },
                { days: 30, label: "30D" },
              ].map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setRepoDays(opt.days)}
                  className={`flex-1 h-12 rounded-lg text-sm font-medium transition-colors ${
                    repoDays === opt.days
                      ? "bg-[#162B4D] text-white"
                      : "bg-[#F1F5F9] text-[#334155] hover:bg-[#E2E8F0]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {repoPreview && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-y border-[#F1F5F9] text-sm">
            <div>
              <span className="text-[#64748B] block">Cash received</span>
              <span className="font-num font-semibold text-[#047857] mt-0.5 block">
                {formatUsd(repoPreview.purchasePrice, 2)}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">
                Interest ({repoDays}d, Act/360)
              </span>
              <span className="font-num font-medium text-[#0F172A] mt-0.5 block">
                {formatUsd(repoPreview.repoInterest, 2)}
              </span>
            </div>
            <div>
              <span className="text-[#64748B] block">
                Repurchase due (mark ${Number(clearingPricePer100) / 1_000_000 > 0 ? (Number(clearingPricePer100) / 1_000_000).toFixed(2) : formatPricePer100(clearingPricePer100)})
              </span>
              <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                {formatUsd(repoPreview.repurchasePrice, 2)}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4">
          {!readiness.isConnected ? (
            <button
              type="button"
              onClick={readiness.connectWallet}
              disabled={readiness.isConnecting}
              className="w-full sm:w-auto rounded-lg bg-[#162B4D] text-white h-12 px-6 text-[15px] font-medium hover:bg-[#0F1F3A] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Wallet className="w-4 h-4" />
              Connect Wallet
            </button>
          ) : !readiness.onBscTestnet ? (
            <button
              type="button"
              onClick={readiness.switchToBscTestnet}
              disabled={readiness.isSwitching}
              className="w-full sm:w-auto rounded-lg bg-[#162B4D] text-white h-12 px-6 text-[15px] font-medium hover:bg-[#0F1F3A] transition-colors"
            >
              Switch to BNB Testnet
            </button>
          ) : !readiness.allOperatorsReady ? (
            <button
              type="button"
              onClick={() => void readiness.handleAuthorizeOperators()}
              disabled={readiness.opBusy}
              className="w-full sm:w-auto rounded-lg bg-[#162B4D] text-white h-12 px-6 text-[15px] font-medium hover:bg-[#0F1F3A] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              {readiness.opBusy
                ? "Authorizing access..."
                : "Authorize Trading Access"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleOpenRepo()}
              disabled={busy || !repoParParsed || repoParParsed <= 0n}
              className="w-full sm:w-auto rounded-lg bg-[#162B4D] text-white h-12 px-6 text-[15px] font-medium hover:bg-[#0F1F3A] disabled:opacity-40 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4" />
              {busy ? "Encrypting & opening..." : "Open Overnight Financing"}
            </button>
          )}
          <span className="text-[13px] text-[#64748B]">
            Collateral and cash amounts remain encrypted on-chain.
          </span>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            className={`text-sm py-3 px-4 rounded-lg ${
              errorMsg
                ? "bg-[#FEF2F2] text-[#991B1B]"
                : "bg-[#ECFDF5] text-[#047857]"
            }`}
          >
            <div className="flex items-start gap-2">
              {errorMsg && <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />}
              <span>{errorMsg || statusMsg}</span>
            </div>
            {lastTxHash && (
              <a
                href={bscScanTx(lastTxHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline font-medium mt-1"
              >
                View transaction
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* Borderless Positions List */}
      <div className="pt-6 border-t border-[#E5E7EB] space-y-4">
        <h4 className="text-[15px] font-semibold text-[#0F172A]">
          Your positions ({userRepos.length})
        </h4>

        {userRepos.length === 0 ? (
          <p className="text-sm text-[#64748B]">
            {readiness.isConnected
              ? `No financing positions opened against ${offering.symbol} yet.`
              : "Connect your wallet to inspect confidential financing positions."}
          </p>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {userRepos.map((pos) => {
              const dec = decryptedRepos[pos.repoId.toString()];
              return (
                <div key={pos.repoId.toString()} className="py-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-sm font-semibold text-[#0F172A]">
                        Position #{pos.repoId.toString()} · {pos.repoDays}-day term
                      </span>
                      <div className="text-[13px] text-[#64748B] font-num mt-0.5">
                        Matures {formatUtcDate(pos.maturityTimestamp)}
                      </div>
                    </div>
                    <span
                      className={`text-[13px] font-medium ${
                        pos.active ? "text-[#047857]" : "text-[#64748B]"
                      }`}
                    >
                      {pos.active ? "Active" : "Closed"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                    <div>
                      <span className="text-[#64748B] block">Collateral</span>
                      <span className="font-num font-medium text-[#0F172A]">
                        {dec ? formatUsd(dec.pledgedPar, 2) : "Encrypted"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Borrowed cash</span>
                      <span className="font-num font-medium text-[#047857]">
                        {dec ? formatUsd(dec.purchasePrice, 2) : "Encrypted"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Repurchase due</span>
                      <span className="font-num font-semibold text-[#0F172A]">
                        {dec ? formatUsd(dec.repurchasePrice, 2) : "Encrypted"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => void handleDecryptRepo(pos)}
                      disabled={!readiness.onBscTestnet || busy}
                      className="rounded-lg border border-[#CBD5E1] bg-white px-4 h-10 text-sm font-medium text-[#0F172A] hover:border-[#162B4D] inline-flex items-center gap-2 transition-colors"
                    >
                      <Unlock className="w-4 h-4" />
                      {readiness.hasPermit ? "Reveal Details" : "Permit & Reveal"}
                    </button>
                    {pos.active && (
                      <button
                        type="button"
                        onClick={() => void handleRepayRepo(pos.repoId)}
                        disabled={!readiness.onBscTestnet || busy}
                        className="rounded-lg bg-[#162B4D] text-white px-4 h-10 text-sm font-medium hover:bg-[#0F1F3A] disabled:opacity-40 transition-colors"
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
  );
}
