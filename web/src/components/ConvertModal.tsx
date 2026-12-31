import { useEffect, useState } from "react";
import {
  ArrowLeftRight,
  ExternalLink,
  Eye,
  Lock,
  ShieldAlert,
  Wallet,
  X,
} from "lucide-react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { Hex } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { ERC20_MOCK_ABI } from "../lib/abis.ts";
import {
  bscScanTx,
  CONTRACTS,
  OFFICIAL_USDC_MINT_MAX,
  USD_UNIT,
} from "../lib/contracts.ts";
import { formatUsd, parseUsdInput } from "../lib/treasuryMath.ts";

type ConvertMode = "shield" | "unshield";

interface ConvertModalProps {
  open: boolean;
  onClose: () => void;
  readiness: DeskReadinessController;
  onRefresh: () => void;
}

export function ConvertModal({
  open,
  onClose,
  readiness,
  onRefresh,
}: ConvertModalProps) {
  const sdk = useZamaSDK();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [mode, setMode] = useState<ConvertMode>("shield");
  const [amountStr, setAmountStr] = useState("100000");
  const [pendingUnwrapTx, setPendingUnwrapTx] = useState<Hex | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setLastTxHash(null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !readiness.onBscTestnet || !readiness.address) {
      setPendingUnwrapTx(null);
      return;
    }
    let cancelled = false;
    const checkPending = async () => {
      try {
        const wrapped = sdk.createWrappedToken(CONTRACTS.officialCUSDCMock);
        const pending = await wrapped.getPendingUnshield();
        if (!cancelled) setPendingUnwrapTx(pending ?? null);
      } catch {
        if (!cancelled) setPendingUnwrapTx(null);
      }
    };
    void checkPending();
    return () => {
      cancelled = true;
    };
  }, [open, readiness.onBscTestnet, readiness.address, sdk]);

  if (!open) return null;

  const parsedAmount = parseUsdInput(amountStr);
  const publicBalance = readiness.usdcMockBalance;
  const privateBalance = readiness.decryptedBalances.cUsd;

  async function handleMintPublicUsdc() {
    if (!readiness.address || !walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg("Minting $1,000,000 test USDC...");
      const txHash = await walletClient.writeContract({
        address: CONTRACTS.officialUSDCMock,
        abi: ERC20_MOCK_ABI,
        functionName: "mint",
        args: [readiness.address, OFFICIAL_USDC_MINT_MAX],
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setLastTxHash(txHash);
      setStatusMsg("Minted $1,000,000 public test USDC.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Minting failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleShield() {
    if (!parsedAmount || parsedAmount <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const wrapped = sdk.createWrappedToken(CONTRACTS.officialCUSDCMock);
      setStatusMsg("Step 1/2: Approving USDC allowance...");
      const res = await wrapped.shield(parsedAmount, {
        approvalStrategy: "exact",
        onApprovalSubmitted: (txHash) => {
          setLastTxHash(txHash);
          setStatusMsg("Step 2/2: Shielding USDC into confidential cUSDC...");
        },
        onShieldSubmitted: (txHash) => {
          setLastTxHash(txHash);
          setStatusMsg("Confirming shield transaction on-chain...");
        },
      });
      setLastTxHash(res.txHash);
      setStatusMsg(`Shielded ${formatUsd(parsedAmount, 2)} into cUSDC.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to shield USDC."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleUnshield() {
    if (!parsedAmount || parsedAmount <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const wrapped = sdk.createWrappedToken(CONTRACTS.officialCUSDCMock);
      setStatusMsg("Step 1/2: Submitting confidential unwrap request...");
      const res = await wrapped.unshield(parsedAmount, {
        onUnwrapSubmitted: (txHash) => {
          setLastTxHash(txHash);
          setPendingUnwrapTx(txHash);
          setStatusMsg(
            "Step 2/2: Waiting for KMS decryption to finalize public USDC..."
          );
        },
        onFinalizing: () => {
          setStatusMsg("Step 2/2: Finalizing public USDC release on-chain...");
        },
        onFinalizeSubmitted: (txHash) => {
          setLastTxHash(txHash);
          setStatusMsg("Confirming finalization transaction...");
        },
      });
      setPendingUnwrapTx(null);
      setLastTxHash(res.txHash);
      setStatusMsg(`Unshielded ${formatUsd(parsedAmount, 2)} to public USDC.`);
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("UNSHIELD_ALREADY_FINALIZED") || msg.toLowerCase().includes("already finalized")) {
        setPendingUnwrapTx(null);
        setStatusMsg("Unshield already finalized. Public USDC balance updated.");
        onRefresh();
      } else {
        setErrorMsg(msg || "Failed to unshield cUSDC.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleResumePendingUnshield() {
    if (!pendingUnwrapTx) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const wrapped = sdk.createWrappedToken(CONTRACTS.officialCUSDCMock);
      setStatusMsg("Resuming pending unshield finalization...");
      const res = await wrapped.resumeUnshield(pendingUnwrapTx, {
        onFinalizing: () => {
          setStatusMsg("Finalizing public USDC release on-chain...");
        },
        onFinalizeSubmitted: (txHash) => {
          setLastTxHash(txHash);
          setStatusMsg("Confirming finalization transaction...");
        },
      });
      setPendingUnwrapTx(null);
      setLastTxHash(res.txHash);
      setStatusMsg("Pending unshield completed. Public USDC released.");
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("UNSHIELD_ALREADY_FINALIZED") || msg.toLowerCase().includes("already finalized")) {
        setPendingUnwrapTx(null);
        setStatusMsg("Unshield already finalized. Public USDC balance updated.");
        onRefresh();
      } else {
        setErrorMsg(msg || "Failed to resume pending unshield.");
      }
    } finally {
      setBusy(false);
    }
  }

  const maxShieldUsd =
    publicBalance > 0n ? (publicBalance / USD_UNIT).toString() : undefined;
  const maxUnshieldUsd =
    privateBalance !== null && privateBalance > 0n
      ? (privateBalance / USD_UNIT).toString()
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white border border-[#E5E7EB] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ArrowLeftRight className="w-4 h-4 text-[#162B4D]" />
            <div>
              <h3 className="text-[16px] font-semibold text-[#0F172A]">
                Convert USDC ↔ cUSDC
              </h3>
              <p className="text-sm text-[#64748B]">
                1:1 ERC-7984 confidential wrapper
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Underline Mode Switcher */}
          <div className="flex items-center gap-6 border-b border-[#E5E7EB]">
            {(
              [
                { id: "shield", label: "Shield (USDC → cUSDC)" },
                { id: "unshield", label: "Unshield (cUSDC → USDC)" },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id);
                    setErrorMsg(null);
                  }}
                  className={`pb-3 text-[15px] font-medium border-b-2 -mb-px transition-colors ${
                    active
                      ? "border-[#162B4D] text-[#162B4D]"
                      : "border-transparent text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {pendingUnwrapTx && (
            <div className="rounded-lg bg-[#FFFBEB] p-3.5 text-sm text-[#92400E] space-y-2.5">
              <p className="leading-snug">
                An earlier unshield request is awaiting finalization to release public USDC.
              </p>
              <button
                type="button"
                onClick={() => void handleResumePendingUnshield()}
                disabled={busy}
                className="w-full h-10 rounded-lg bg-[#B45309] hover:bg-[#92400E] text-white text-sm font-medium disabled:opacity-40 transition-colors"
              >
                Resume Pending Unshield
              </button>
            </div>
          )}

          {/* Balance Line */}
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#64748B]">
              {mode === "shield" ? "Public USDC balance" : "Confidential cUSDC"}
            </span>
            {mode === "shield" ? (
              <div className="flex items-center gap-3">
                <span className="font-num font-medium text-[#0F172A]">
                  {formatUsd(publicBalance, 2)}
                </span>
                {publicBalance === 0n && readiness.onBscTestnet && (
                  <button
                    type="button"
                    onClick={() => void handleMintPublicUsdc()}
                    disabled={busy}
                    className="text-[#162B4D] font-medium hover:underline"
                  >
                    Mint $1M Test USDC
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <span className="font-num font-medium text-[#0F172A]">
                  {privateBalance !== null
                    ? formatUsd(privateBalance, 2)
                    : "Encrypted"}
                </span>
                {privateBalance === null && readiness.onBscTestnet && (
                  <button
                    type="button"
                    onClick={() => void readiness.handleDecryptPortfolio()}
                    disabled={readiness.decryptBusy}
                    className="inline-flex items-center gap-1 text-[#162B4D] font-medium hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Reveal
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Amount Input */}
          <div className="space-y-2.5">
            <div className="field-input flex items-center px-4 h-[52px]">
              <span className="font-num text-lg text-[#64748B] select-none">
                $
              </span>
              <input
                type="text"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="100000"
                className="w-full bg-transparent px-2.5 font-num text-[20px] font-medium text-[#0F172A] focus:outline-none"
              />
              <span className="text-sm font-medium text-[#64748B] shrink-0">
                {mode === "shield" ? "USDC" : "cUSDC"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {[
                { label: "$50k", val: "50000" },
                { label: "$100k", val: "100000" },
                { label: "$250k", val: "250000" },
                ...((mode === "shield" ? maxShieldUsd : maxUnshieldUsd)
                  ? [
                      {
                        label: "Max",
                        val: (mode === "shield"
                          ? maxShieldUsd
                          : maxUnshieldUsd)!,
                      },
                    ]
                  : []),
              ].map((chip) => {
                const active = amountStr.replace(/[,_\s$]/g, "") === chip.val;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setAmountStr(chip.val)}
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
          </div>

          <p className="text-sm text-[#64748B] leading-relaxed">
            {mode === "shield"
              ? "Converts public ERC-20 USDC into encrypted cUSDC balances used for sealed bidding and settlement."
              : "Unwraps encrypted cUSDC back to public ERC-20 USDC in two steps: request unwrap, then finalize via threshold decryption."}
          </p>

          {!readiness.isConnected ? (
            <button
              type="button"
              onClick={readiness.connectWallet}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Wallet className="w-4 h-4" />
              Connect Wallet
            </button>
          ) : !readiness.onBscTestnet ? (
            <button
              type="button"
              onClick={readiness.switchToBscTestnet}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium transition-colors"
            >
              Switch to BNB Testnet
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                void (mode === "shield" ? handleShield() : handleUnshield())
              }
              disabled={busy || !parsedAmount || parsedAmount <= 0n}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium disabled:opacity-40 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Lock className="w-4 h-4" />
              {busy
                ? mode === "shield"
                  ? "Shielding USDC..."
                  : "Unshielding cUSDC..."
                : mode === "shield"
                ? "Shield USDC to cUSDC"
                : "Unshield cUSDC to USDC"}
            </button>
          )}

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
      </div>
    </div>
  );
}
