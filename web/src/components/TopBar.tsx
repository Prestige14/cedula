import {
  ChevronDown,
  ChevronUp,
  Eye,
  Landmark,
  Lock,
  LogOut,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { useDisconnect } from "wagmi";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { formatAddress, formatUsd } from "../lib/treasuryMath.ts";

export type WorkspaceTab = "auctions" | "repo" | "audit";

interface TopBarProps {
  activeWorkspace: WorkspaceTab;
  onSelectWorkspace: (ws: WorkspaceTab) => void;
  openSeriesCount: number;
  activeRepoCount: number;
  readiness: DeskReadinessController;
  setupExpanded: boolean;
  onToggleSetup: () => void;
}

export function TopBar({
  activeWorkspace,
  onSelectWorkspace,
  openSeriesCount,
  activeRepoCount,
  readiness,
  setupExpanded,
  onToggleSetup,
}: TopBarProps) {
  const { disconnect } = useDisconnect();

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof ShieldCheck;
    count?: number;
  }> = [
    {
      id: "auctions",
      label: "Primary Auctions",
      icon: ShieldCheck,
      count: openSeriesCount > 0 ? openSeriesCount : undefined,
    },
    {
      id: "repo",
      label: "Overnight Repo",
      icon: Landmark,
      count: activeRepoCount > 0 ? activeRepoCount : undefined,
    },
    {
      id: "audit",
      label: "Audit & Issuer",
      icon: Scale,
    },
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-[2px] border-b border-[#E4E5EA]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Brand + Primary Module Navigation */}
          <div className="flex items-center gap-6 min-w-0 h-full">
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onSelectWorkspace("auctions")}
                className="font-serif text-[23px] font-semibold tracking-tight text-[#0F172A] leading-none"
              >
                Cedula
              </button>
              <span className="hidden xl:inline-flex items-center gap-1 rounded-[3px] border border-[#E4E5EA] bg-[#FAF9F6] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-[#475569]">
                <Lock className="w-2.5 h-2.5 text-[#065F46]" />
                FHEVM · BSC 97
              </span>
            </div>

            <nav
              aria-label="Desk Workspaces"
              className="hidden md:flex items-center gap-1 h-full"
            >
              {navItems.map((item) => {
                const active = activeWorkspace === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectWorkspace(item.id)}
                    className={`relative h-full px-3.5 inline-flex items-center gap-2 text-xs font-medium transition-colors ${
                      active
                        ? "text-[#0F172A]"
                        : "text-[#64748B] hover:text-[#0F172A]"
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        active ? "text-[#0F172A]" : "text-[#94A3B8]"
                      }`}
                    />
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <span
                        className={`font-num text-[10px] px-1.5 py-0.25 rounded-full ${
                          active
                            ? "bg-[#0F172A] text-white"
                            : "bg-[#F1F5F9] text-[#475569]"
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                    {active && (
                      <span className="absolute bottom-0 left-3 right-3 h-[2px] bg-[#0F172A]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Utility Cluster: Setup Pill, Shielded Balance, Wallet */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Desk Setup / Faucet Drawer Toggle */}
            <button
              type="button"
              onClick={onToggleSetup}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                setupExpanded
                  ? "border-[#0F172A] bg-[#FAF9F6] text-[#0F172A]"
                  : "border-[#E4E5EA] bg-white text-[#475569] hover:border-[#94A3B8] hover:text-[#0F172A]"
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>Desk Setup</span>
              <span
                className={`font-num text-[10px] px-1.5 py-px rounded-[3px] ${
                  readiness.completedSteps === 4
                    ? "bg-[#ECFDF5] text-[#065F46]"
                    : "bg-[#FFFBEB] text-[#92400E]"
                }`}
              >
                {readiness.completedSteps}/4
              </span>
              {setupExpanded ? (
                <ChevronUp className="w-3 h-3 text-[#64748B]" />
              ) : (
                <ChevronDown className="w-3 h-3 text-[#64748B]" />
              )}
            </button>

            {/* Explicit Shielded Balance Pill (DecryptGate on click only) */}
            {readiness.onBscTestnet && (
              <button
                type="button"
                onClick={() => void readiness.handleDecryptPortfolio()}
                disabled={readiness.decryptBusy}
                title={
                  readiness.decryptedBalances.cUsd !== null
                    ? "Click to refresh decrypted cUSDC & cBOND balances"
                    : "Decrypt shielded cUSDC & cBOND balances via EIP-712 permit"
                }
                className="hidden lg:inline-flex items-center gap-1.5 rounded-[4px] border border-[#E4E5EA] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] hover:border-[#065F46] transition-colors disabled:opacity-50"
              >
                <Eye className="w-3 h-3 text-[#065F46]" />
                <span className="font-mono text-[10px] uppercase text-[#64748B]">
                  cUSDC
                </span>
                <span className="font-num font-medium text-[#0F172A]">
                  {readiness.decryptBusy
                    ? "Decrypting..."
                    : readiness.decryptedBalances.cUsd !== null
                    ? formatUsd(readiness.decryptedBalances.cUsd, 2)
                    : "••••••"}
                </span>
              </button>
            )}

            {/* Wallet Connect / Account */}
            {!readiness.isConnected ? (
              <button
                type="button"
                onClick={readiness.connectWallet}
                disabled={readiness.isConnecting}
                className="inline-flex items-center gap-2 rounded-[4px] bg-[#0F172A] text-white text-xs font-medium px-3.5 py-2 hover:bg-[#1E293B] disabled:opacity-50 transition-colors"
              >
                <Wallet className="w-3.5 h-3.5" />
                {readiness.isConnecting ? "Connecting..." : "Connect Wallet"}
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                {!readiness.onBscTestnet ? (
                  <button
                    type="button"
                    onClick={readiness.switchToBscTestnet}
                    disabled={readiness.isSwitching}
                    className="badge-danger py-1.5 px-2.5 hover:bg-[#FEE2E2] transition-colors"
                  >
                    {readiness.isSwitching
                      ? "Switching..."
                      : `Switch Chain (${readiness.chainId} -> 97)`}
                  </button>
                ) : (
                  <span className="hidden sm:inline-flex items-center gap-1.5 rounded-[4px] border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1.5 font-mono text-[10px] font-medium text-[#065F46]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#065F46]" />
                    BSC 97
                  </span>
                )}
                <span className="font-num text-xs rounded-[4px] bg-[#FAF9F6] border border-[#E4E5EA] px-2.5 py-1.5 text-[#0F172A]">
                  {formatAddress(readiness.address)}
                </span>
                <button
                  type="button"
                  onClick={() => disconnect()}
                  title="Disconnect wallet"
                  className="p-1.5 rounded-[4px] border border-[#E4E5EA] text-[#64748B] hover:text-[#0F172A] hover:bg-[#FAF9F6] transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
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
