import {
  CheckCircle2,
  Coins,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unlock,
  X,
} from "lucide-react";
import type { OfferingView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { bscScanTx } from "../lib/contracts.ts";
import { formatHandle, formatUsd } from "../lib/treasuryMath.ts";

interface ReadinessStripProps {
  activeOffering?: OfferingView;
  readiness: DeskReadinessController;
  expanded: boolean;
  onCollapse: () => void;
}

export function ReadinessStrip({
  activeOffering,
  readiness,
  expanded,
  onCollapse,
}: ReadinessStripProps) {
  if (!expanded && !readiness.statusMsg && !readiness.errorMsg) {
    return null;
  }

  return (
    <section className="bg-[#FAF9F6] border-b border-[#E4E5EA]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5">
        {expanded && (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 flex-1">
              {/* Step 1: Network */}
              <div className="bg-white border border-[#E4E5EA] rounded-[4px] px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full font-mono text-[10px] font-semibold inline-flex items-center justify-center shrink-0 ${
                      readiness.onBscTestnet
                        ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                        : "bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]"
                    }`}
                  >
                    1
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#64748B]">
                      Network
                    </div>
                    <div className="text-[11px] font-medium text-[#0F172A] truncate">
                      {!readiness.isConnected
                        ? "Connect Wallet"
                        : readiness.onBscTestnet
                        ? "BSC Testnet (97)"
                        : `Chain ${readiness.chainId}`}
                    </div>
                  </div>
                </div>
                {readiness.onBscTestnet ? (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : !readiness.isConnected ? (
                  <button
                    type="button"
                    onClick={readiness.connectWallet}
                    disabled={readiness.isConnecting}
                    className="rounded-[3px] bg-[#0F172A] text-white text-[10px] font-medium px-2 py-1 hover:bg-[#1E293B] disabled:opacity-50 shrink-0"
                  >
                    Connect
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={readiness.switchToBscTestnet}
                    disabled={readiness.isSwitching}
                    className="rounded-[3px] bg-[#0F172A] text-white text-[10px] font-medium px-2 py-1 hover:bg-[#1E293B] disabled:opacity-50 shrink-0"
                  >
                    Switch 97
                  </button>
                )}
              </div>

              {/* Step 2: 1-Click Judge Faucet */}
              <div className="bg-white border border-[#E4E5EA] rounded-[4px] px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full font-mono text-[10px] font-semibold inline-flex items-center justify-center shrink-0 bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]">
                    2
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#64748B]">
                      Judge Faucet
                    </div>
                    <div className="font-num text-[11px] text-[#0F172A] truncate">
                      {!readiness.isConnected
                        ? "Mint & Shield $1M"
                        : readiness.decryptedBalances.cUsd !== null
                        ? `${formatUsd(readiness.decryptedBalances.cUsd, 2)} cUSDC`
                        : `USDC ${formatUsd(readiness.usdcMockBalance, 0)} · ${formatHandle(readiness.cUsdBalanceHandle)}`}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void readiness.handleJudgeFunding()}
                  disabled={!readiness.onBscTestnet || readiness.fundingBusy}
                  className="inline-flex items-center gap-1 rounded-[3px] border border-[#0F172A] bg-white text-[#0F172A] text-[10px] font-medium px-2 py-1 hover:bg-[#0F172A] hover:text-white disabled:opacity-40 transition-colors shrink-0"
                >
                  <Coins className="w-3 h-3" />
                  {readiness.fundingBusy ? "Minting..." : "Mint $1M"}
                </button>
              </div>

              {/* Step 3: ERC-7984 Operator */}
              <div className="bg-white border border-[#E4E5EA] rounded-[4px] px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full font-mono text-[10px] font-semibold inline-flex items-center justify-center shrink-0 ${
                      readiness.allOperatorsReady
                        ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                        : "bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]"
                    }`}
                  >
                    3
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#64748B]">
                      ERC-7984 Operator
                    </div>
                    <div className="font-mono text-[11px] text-[#0F172A] truncate">
                      {!readiness.isConnected
                        ? "cUSDC + cBOND"
                        : readiness.allOperatorsReady
                        ? "Desk Authorized"
                        : `cUSDC:${readiness.isSettlementOperator ? "OK" : "NO"} · ${activeOffering?.symbol ?? "BOND"}:${readiness.isBondOperator ? "OK" : "NO"}`}
                    </div>
                  </div>
                </div>
                {readiness.allOperatorsReady ? (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : (
                  <button
                    type="button"
                    onClick={() => void readiness.handleAuthorizeOperators()}
                    disabled={!readiness.onBscTestnet || readiness.opBusy}
                    className="inline-flex items-center gap-1 rounded-[3px] border border-[#0F172A] bg-white text-[#0F172A] text-[10px] font-medium px-2 py-1 hover:bg-[#0F172A] hover:text-white disabled:opacity-40 transition-colors shrink-0"
                  >
                    <KeyRound className="w-3 h-3" />
                    {readiness.opBusy ? "Signing..." : "Authorize"}
                  </button>
                )}
              </div>

              {/* Step 4: Explicit DecryptGate */}
              <div className="bg-white border border-[#E4E5EA] rounded-[4px] px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-full font-mono text-[10px] font-semibold inline-flex items-center justify-center shrink-0 ${
                      readiness.hasPermit
                        ? "bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]"
                        : "bg-[#F1F5F9] text-[#475569] border border-[#CBD5E1]"
                    }`}
                  >
                    4
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono uppercase tracking-[0.05em] text-[#64748B]">
                      DecryptGate (EIP-712)
                    </div>
                    <div className="font-num text-[11px] text-[#0F172A] truncate">
                      {!readiness.isConnected
                        ? "Click-to-Decrypt"
                        : readiness.decryptedBalances.bond !== null
                        ? `${activeOffering?.symbol ?? "cBOND"}: ${formatUsd(readiness.decryptedBalances.bond, 2)}`
                        : readiness.hasPermit
                        ? "Permit Active"
                        : "Sealed · Opt-in"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void readiness.handleDecryptPortfolio()}
                    disabled={!readiness.onBscTestnet || readiness.decryptBusy}
                    className="inline-flex items-center gap-1 rounded-[3px] bg-[#065F46] text-white text-[10px] font-medium px-2 py-1 hover:bg-[#047857] disabled:opacity-40 transition-colors"
                  >
                    {readiness.hasPermit ? (
                      <Unlock className="w-3 h-3" />
                    ) : (
                      <Lock className="w-3 h-3" />
                    )}
                    {readiness.decryptBusy
                      ? "..."
                      : readiness.hasPermit
                      ? "Decrypt"
                      : "Permit"}
                  </button>
                  {readiness.hasPermit && (
                    <button
                      type="button"
                      onClick={() => void readiness.handleRevokePermit()}
                      title="Revoke EIP-712 decryption permit"
                      className="p-1 rounded-[3px] border border-[#CBD5E1] bg-white text-[#64748B] hover:text-[#991B1B] hover:border-[#FECACA]"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onCollapse}
              title="Hide desk setup strip"
              className="hidden lg:inline-flex p-1.5 rounded-[4px] text-[#64748B] hover:text-[#0F172A] hover:bg-white border border-transparent hover:border-[#E4E5EA] transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(readiness.statusMsg || readiness.errorMsg) && (
          <div
            className={`${expanded ? "mt-2" : ""} rounded-[4px] px-3 py-1.5 text-[11px] font-mono flex items-center justify-between gap-3 border ${
              readiness.errorMsg
                ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              {readiness.errorMsg ? (
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              ) : null}
              {readiness.errorMsg || readiness.statusMsg}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {readiness.lastTxHash && (
                <a
                  href={bscScanTx(readiness.lastTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline"
                >
                  BscScan Tx
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={readiness.clearFeedback}
                className="opacity-70 hover:opacity-100"
                title="Dismiss"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
