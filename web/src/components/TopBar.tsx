import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Coins,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  Wallet,
} from "lucide-react";
import type { Address } from "viem";
import { useDisconnect } from "wagmi";
import type { OfferingView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { formatAddress, formatUsd } from "../lib/treasuryMath.ts";

export type WorkspaceTab = "auctions" | "repo" | "audit";

interface TopBarProps {
  activeWorkspace: WorkspaceTab;
  onSelectWorkspace: (ws: WorkspaceTab) => void;
  activeOffering?: OfferingView;
  deskOwner?: Address;
  openSeriesCount: number;
  activeRepoCount: number;
  readiness: DeskReadinessController;
  onOpenIssuerModal: () => void;
}

export function TopBar({
  activeWorkspace,
  onSelectWorkspace,
  activeOffering,
  deskOwner,
  openSeriesCount,
  activeRepoCount,
  readiness,
  onOpenIssuerModal,
}: TopBarProps) {
  const { disconnect } = useDisconnect();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isOwner = Boolean(
    readiness.address &&
      deskOwner &&
      readiness.address.toLowerCase() === deskOwner.toLowerCase()
  );

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [menuOpen]);

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    count?: number;
  }> = [
    {
      id: "auctions",
      label: "Primary Markets",
      count: openSeriesCount > 0 ? openSeriesCount : undefined,
    },
    {
      id: "repo",
      label: "Repo Facility",
      count: activeRepoCount > 0 ? activeRepoCount : undefined,
    },
    {
      id: "audit",
      label: "Transparency & Audit",
    },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-[2px] border-b border-[#E4E5EA]">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Brand + Clean Sentence-Case Navigation */}
          <div className="flex items-center gap-8 min-w-0 h-full">
            <button
              type="button"
              onClick={() => onSelectWorkspace("auctions")}
              className="font-serif text-[24px] font-semibold tracking-tight text-[#0F172A] leading-none shrink-0"
            >
              Cedula
            </button>

            <nav
              aria-label="Desk Workspaces"
              className="hidden md:flex items-center gap-1 h-full"
            >
              {navItems.map((item) => {
                const active = activeWorkspace === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`relative h-full px-3.5 inline-flex items-center gap-2 text-[13px] font-medium transition-colors ${
                      active
                        ? "text-[#0F172A]"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <span
                        className={`font-num text-[10px] px-1.5 py-0.25 rounded-full leading-tight ${
                          active
                            ? "bg-[#0F172A] text-white"
                            : "bg-[#F1F5F9] text-[#475569]"
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute bottom-0 left-3.5 right-3.5 h-[2px] bg-[#0F172A]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Utility Cluster */}
          <div className="flex items-center gap-2.5 shrink-0">
            {isOwner && readiness.onBscTestnet && (
              <button
                type="button"
                onClick={onOpenIssuerModal}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-white text-[#0F172A] text-xs font-medium px-3 py-1.5 hover:border-[#0F172A] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New Issuance
              </button>
            )}

            {!readiness.isConnected ? (
              <>
                <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#64748B] pr-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#065F46]" />
                  BNB Testnet
                </span>
                <button
                  type="button"
                  onClick={readiness.connectWallet}
                  disabled={readiness.isConnecting}
                  className="inline-flex items-center gap-2 rounded-[6px] bg-[#0F172A] text-white text-xs font-medium px-4 py-2 hover:bg-[#1E293B] disabled:opacity-50 transition-colors"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  {readiness.isConnecting ? "Connecting..." : "Connect Wallet"}
                </button>
              </>
            ) : !readiness.onBscTestnet ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={readiness.switchToBscTestnet}
                  disabled={readiness.isSwitching}
                  className="rounded-[6px] bg-[#991B1B] text-white text-xs font-medium px-3.5 py-2 hover:bg-[#7F1D1D] transition-colors disabled:opacity-50"
                >
                  {readiness.isSwitching
                    ? "Switching..."
                    : "Switch to BNB Testnet"}
                </button>
                <button
                  type="button"
                  onClick={() => disconnect()}
                  title="Disconnect wallet"
                  className="p-2 rounded-[6px] border border-[#E4E5EA] text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF9F6]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <>
                {/* Discreet Testnet Faucet Button */}
                <button
                  type="button"
                  onClick={() => void readiness.handleJudgeFunding()}
                  disabled={readiness.fundingBusy}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-[6px] border border-[#E4E5EA] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#334155] hover:border-[#0F172A] hover:text-[#0F172A] transition-colors disabled:opacity-50"
                >
                  <Coins className="w-3.5 h-3.5 text-[#92400E]" />
                  {readiness.fundingBusy ? "Minting..." : "Testnet Faucet"}
                </button>

                {/* Shielded Balance & Account Popover */}
                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-[#E4E5EA] bg-white pl-3 pr-2.5 py-1.5 text-xs hover:border-[#94A3B8] transition-colors"
                  >
                    <span className="hidden lg:inline-flex items-center gap-1.5 pr-2 border-r border-[#E4E5EA]">
                      <Lock className="w-3 h-3 text-[#065F46]" />
                      <span className="font-num font-medium text-[#0F172A]">
                        {readiness.decryptedBalances.cUsd !== null
                          ? formatUsd(readiness.decryptedBalances.cUsd, 2)
                          : "••••••"}
                      </span>
                      <span className="text-[11px] text-[#64748B]">cUSDC</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#065F46]" />
                      <span className="font-num text-[#0F172A]">
                        {formatAddress(readiness.address)}
                      </span>
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-72 rounded-[8px] bg-white border border-[#E4E5EA] shadow-lg overflow-hidden z-40">
                      <div className="p-4 border-b border-[#E4E5EA] bg-[#FAF9F6]">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-[#64748B]">
                            Connected account
                          </span>
                          <span className="badge-verified">BNB Testnet</span>
                        </div>
                        <div className="font-num text-xs font-medium text-[#0F172A] mt-1">
                          {formatAddress(readiness.address)}
                        </div>
                      </div>

                      <div className="p-4 space-y-3">
                        {/* Shielded balances */}
                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-[#64748B]">Shielded cUSDC</span>
                            <span className="font-num font-medium text-[#0F172A]">
                              {readiness.decryptedBalances.cUsd !== null
                                ? formatUsd(readiness.decryptedBalances.cUsd, 2)
                                : "••••••"}
                            </span>
                          </div>
                          {activeOffering && (
                            <div className="flex items-center justify-between">
                              <span className="text-[#64748B]">
                                {activeOffering.symbol}
                              </span>
                              <span className="font-num font-medium text-[#0F172A]">
                                {readiness.decryptedBalances.bond !== null
                                  ? formatUsd(readiness.decryptedBalances.bond, 2)
                                  : "••••••"}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between">
                            <span className="text-[#64748B]">Desk access</span>
                            {readiness.allOperatorsReady ? (
                              <span className="inline-flex items-center gap-1 text-[#065F46] font-medium">
                                <CheckCircle2 className="w-3 h-3" />
                                Authorized
                              </span>
                            ) : (
                              <span className="text-[#92400E] font-medium">
                                Setup needed
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-2 border-t border-[#E4E5EA]">
                          <button
                            type="button"
                            onClick={() => void readiness.handleDecryptPortfolio()}
                            disabled={readiness.decryptBusy}
                            className="w-full rounded-[6px] bg-[#065F46] text-white py-2 px-3 text-xs font-medium hover:bg-[#047857] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {readiness.decryptBusy
                              ? "Revealing..."
                              : readiness.hasPermit
                              ? "Refresh Private Balances"
                              : "Reveal Private Balances"}
                          </button>

                          {!readiness.allOperatorsReady && (
                            <button
                              type="button"
                              onClick={() => void readiness.handleAuthorizeOperators()}
                              disabled={readiness.opBusy}
                              className="w-full rounded-[6px] border border-[#CBD5E1] bg-white text-[#0F172A] py-2 px-3 text-xs font-medium hover:border-[#0F172A] disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              {readiness.opBusy
                                ? "Authorizing..."
                                : "Authorize Desk Access"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => void readiness.handleJudgeFunding()}
                            disabled={readiness.fundingBusy}
                            className="w-full sm:hidden rounded-[6px] border border-[#E4E5EA] bg-[#FAF9F6] text-[#0F172A] py-2 px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5"
                          >
                            <Coins className="w-3.5 h-3.5 text-[#92400E]" />
                            {readiness.fundingBusy
                              ? "Minting..."
                              : "Mint $1M Testnet cUSDC"}
                          </button>

                          {readiness.hasPermit && (
                            <button
                              type="button"
                              onClick={() => void readiness.handleRevokePermit()}
                              className="w-full rounded-[6px] border border-[#E4E5EA] bg-white text-[#475569] py-1.5 px-3 text-xs hover:text-[#991B1B] hover:border-[#FECACA] inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Lock / Revoke Viewing Permit
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              disconnect();
                            }}
                            className="w-full rounded-[6px] py-1.5 px-3 text-xs text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF9F6] inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Disconnect
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Mobile Workspace Navigation Row */}
        <nav
          aria-label="Mobile Desk Workspaces"
          className="md:hidden grid grid-cols-3 border-t border-[#E4E5EA] -mx-4 px-2"
        >
          {navItems.map((item) => {
            const active = activeWorkspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWorkspace(item.id)}
                className={`py-2.5 text-[11px] font-medium border-b-2 transition-colors ${
                  active
                    ? "border-[#0F172A] text-[#0F172A]"
                    : "border-transparent text-[#64748B]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
