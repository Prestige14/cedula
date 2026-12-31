import { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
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

export type WorkspaceTab = "offerings" | "compliance";

interface TopBarProps {
  activeWorkspace: WorkspaceTab;
  onSelectWorkspace: (ws: WorkspaceTab) => void;
  activeOffering?: OfferingView;
  deskOwner?: Address;
  readiness: DeskReadinessController;
  onOpenIssuerModal: () => void;
  onOpenConvertModal: () => void;
}

export function TopBar({
  activeWorkspace,
  onSelectWorkspace,
  activeOffering,
  deskOwner,
  readiness,
  onOpenIssuerModal,
  onOpenConvertModal,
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

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: "offerings", label: "Offerings" },
    { id: "compliance", label: "Compliance" },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E5E7EB]">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8">
        <div className="h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-10 min-w-0 h-full">
            <button
              type="button"
              onClick={() => onSelectWorkspace("offerings")}
              className="font-serif text-[26px] font-semibold tracking-tight text-[#0F172A] leading-none shrink-0"
            >
              Cedula
            </button>

            <nav
              aria-label="Primary Navigation"
              className="hidden sm:flex items-center gap-7 h-full"
            >
              {navItems.map((item) => {
                const active = activeWorkspace === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`relative h-full inline-flex items-center text-[15px] font-medium transition-colors ${
                      active
                        ? "text-[#162B4D]"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#162B4D]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {isOwner && readiness.onBscTestnet && (
              <button
                type="button"
                onClick={onOpenIssuerModal}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] text-sm font-medium h-10 px-3.5 hover:border-[#162B4D] transition-colors"
              >
                <Plus className="w-4 h-4" />
                New Issuance
              </button>
            )}

            {!readiness.isConnected ? (
              <>
                <span className="hidden sm:inline-flex items-center gap-2 text-sm text-[#64748B] pr-1">
                  <span className="h-2 w-2 rounded-full bg-[#047857]" />
                  BNB Testnet
                </span>
                <button
                  type="button"
                  onClick={readiness.connectWallet}
                  disabled={readiness.isConnecting}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#162B4D] text-white text-[15px] font-medium h-10 px-4 hover:bg-[#0F1F3A] disabled:opacity-50 transition-colors"
                >
                  <Wallet className="w-4 h-4" />
                  {readiness.isConnecting ? "Connecting..." : "Connect Wallet"}
                </button>
              </>
            ) : !readiness.onBscTestnet ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={readiness.switchToBscTestnet}
                  disabled={readiness.isSwitching}
                  className="rounded-lg bg-[#991B1B] text-white text-sm font-medium h-10 px-4 hover:bg-[#7F1D1D] transition-colors disabled:opacity-50"
                >
                  {readiness.isSwitching
                    ? "Switching..."
                    : "Switch to BNB Testnet"}
                </button>
                <button
                  type="button"
                  onClick={() => disconnect()}
                  title="Disconnect wallet"
                  className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-[#E5E7EB] text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onOpenConvertModal}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white h-10 px-3.5 text-sm font-medium text-[#334155] hover:border-[#162B4D] hover:text-[#0F172A] transition-colors"
                >
                  <ArrowLeftRight className="w-4 h-4 text-[#162B4D]" />
                  Convert
                </button>

                <button
                  type="button"
                  onClick={() => void readiness.handleJudgeFunding()}
                  disabled={readiness.fundingBusy}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white h-10 px-3.5 text-sm font-medium text-[#334155] hover:border-[#162B4D] hover:text-[#0F172A] transition-colors disabled:opacity-50"
                >
                  <Coins className="w-4 h-4 text-[#B45309]" />
                  {readiness.fundingBusy ? "Minting..." : "Get Test cUSDC"}
                </button>

                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    onClick={() => setMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-white h-10 px-3.5 text-sm hover:border-[#94A3B8] transition-colors"
                  >
                    <span className="hidden lg:inline-flex items-center gap-1.5 pr-2.5 border-r border-[#E5E7EB]">
                      <Lock className="w-3.5 h-3.5 text-[#047857]" />
                      <span className="font-num font-medium text-[#0F172A]">
                        {readiness.decryptedBalances.cUsd !== null
                          ? formatUsd(readiness.decryptedBalances.cUsd, 2)
                          : "••••••"}
                      </span>
                      <span className="text-[#64748B]">cUSDC</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#047857]" />
                      <span className="font-num text-[#0F172A]">
                        {formatAddress(readiness.address)}
                      </span>
                    </span>
                    <ChevronDown className="w-4 h-4 text-[#64748B]" />
                  </button>

                  {menuOpen && (
                    <div className="absolute right-0 mt-2 w-80 rounded-xl bg-white border border-[#E5E7EB] shadow-lg overflow-hidden z-40">
                      <div className="px-5 py-4 border-b border-[#E5E7EB] bg-[#F8FAFC]">
                        <div className="flex items-center justify-between">
                          <span className="text-sm text-[#64748B]">
                            Connected wallet
                          </span>
                          <span className="text-sm font-medium text-[#047857]">
                            BNB Testnet
                          </span>
                        </div>
                        <div className="font-num text-sm font-medium text-[#0F172A] mt-1">
                          {formatAddress(readiness.address)}
                        </div>
                      </div>

                      <div className="p-5 space-y-4">
                        <div className="space-y-2.5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="text-[#64748B]">Confidential cUSDC</span>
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
                            <span className="text-[#64748B]">Trading access</span>
                            {readiness.allOperatorsReady ? (
                              <span className="inline-flex items-center gap-1.5 text-[#047857] font-medium">
                                <CheckCircle2 className="w-4 h-4" />
                                Ready
                              </span>
                            ) : (
                              <span className="text-[#B45309] font-medium">
                                Setup needed
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2 pt-3 border-t border-[#E5E7EB]">
                          <button
                            type="button"
                            onClick={() => void readiness.handleDecryptPortfolio()}
                            disabled={readiness.decryptBusy}
                            className="w-full rounded-lg bg-[#162B4D] text-white h-10 px-4 text-sm font-medium hover:bg-[#0F1F3A] disabled:opacity-50 inline-flex items-center justify-center gap-2"
                          >
                            <Eye className="w-4 h-4" />
                            {readiness.decryptBusy
                              ? "Revealing..."
                              : readiness.hasPermit
                              ? "Refresh Balances"
                              : "Reveal Balances"}
                          </button>

                          {!readiness.allOperatorsReady && (
                            <button
                              type="button"
                              onClick={() => void readiness.handleAuthorizeOperators()}
                              disabled={readiness.opBusy}
                              className="w-full rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] h-10 px-4 text-sm font-medium hover:border-[#162B4D] disabled:opacity-50 inline-flex items-center justify-center gap-2"
                            >
                              <KeyRound className="w-4 h-4" />
                              {readiness.opBusy
                                ? "Authorizing..."
                                : "Authorize Trading Access"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              onOpenConvertModal();
                            }}
                            className="w-full rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A] h-10 px-4 text-sm font-medium hover:border-[#162B4D] inline-flex items-center justify-center gap-2 transition-colors"
                          >
                            <ArrowLeftRight className="w-4 h-4 text-[#162B4D]" />
                            Convert USDC ↔ cUSDC
                          </button>

                          <button
                            type="button"
                            onClick={() => void readiness.handleJudgeFunding()}
                            disabled={readiness.fundingBusy}
                            className="w-full sm:hidden rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] h-10 px-4 text-sm font-medium inline-flex items-center justify-center gap-2"
                          >
                            <Coins className="w-4 h-4 text-[#B45309]" />
                            {readiness.fundingBusy
                              ? "Minting..."
                              : "Get Test cUSDC"}
                          </button>

                          {readiness.hasPermit && (
                            <button
                              type="button"
                              onClick={() => void readiness.handleRevokePermit()}
                              className="w-full rounded-lg border border-[#E5E7EB] bg-white text-[#475569] h-9 px-3 text-sm hover:text-[#991B1B] hover:border-[#FECACA] inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              Revoke Viewing Permit
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              disconnect();
                            }}
                            className="w-full rounded-lg h-9 px-3 text-sm text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] inline-flex items-center justify-center gap-1.5 transition-colors"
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

        <nav
          aria-label="Mobile Navigation"
          className="sm:hidden flex items-center gap-6 border-t border-[#E5E7EB]"
        >
          {navItems.map((item) => {
            const active = activeWorkspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWorkspace(item.id)}
                className={`py-3 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  active
                    ? "border-[#162B4D] text-[#162B4D]"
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
