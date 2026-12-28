import { ExternalLink, Wallet, LogOut, ShieldCheck } from "lucide-react";
import { useAccount, useChainId, useConnect, useDisconnect } from "wagmi";
import { BSC_TESTNET_CHAIN_ID, bscScanAddress, CONTRACTS } from "../lib/contracts.ts";
import { formatAddress } from "../lib/treasuryMath.ts";

export function TopBar() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;

  return (
    <header className="bg-white border-b border-[#E2E4E9]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-baseline gap-3">
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#0F172A]">
              Cedula
            </h1>
            <span className="hidden sm:inline-block h-4 w-px bg-[#CBD5E1] self-center" />
            <span className="hidden sm:inline text-[11px] font-mono uppercase tracking-[0.08em] text-[#475569]">
              Fixed-Income Issuance &amp; Repo Desk · BSC Testnet (97)
            </span>
          </div>
          <span className="hidden lg:inline-flex badge-verified">
            <ShieldCheck className="w-3 h-3" />
            Zama FHEVM v0.14 · ERC-7984
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-3 text-[11px] font-mono text-[#475569] pr-2 border-r border-[#E2E4E9]">
            <a
              href={bscScanAddress(CONTRACTS.cedulaDesk)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors"
            >
              Desk {formatAddress(CONTRACTS.cedulaDesk)}
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors"
            >
              cUSDC {formatAddress(CONTRACTS.officialCUSDCMock)}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          {!isConnected ? (
            <button
              type="button"
              onClick={() => {
                const injectedConn = connectors[0];
                if (injectedConn) connect({ connector: injectedConn });
              }}
              disabled={isPending}
              className="inline-flex items-center gap-2 bg-[#0F172A] text-white text-xs font-medium px-3.5 py-2 border border-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 transition-colors"
            >
              <Wallet className="w-3.5 h-3.5" />
              {isPending ? "Connecting..." : "Connect Wallet"}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className={onBscTestnet ? "badge-verified" : "badge-danger"}>
                {onBscTestnet ? "Chain 97" : `Chain ${chainId}`}
              </span>
              <span className="font-num text-xs bg-[#FAF9F6] border border-[#E2E4E9] px-2.5 py-1.5 text-[#0F172A]">
                {formatAddress(address)}
              </span>
              <button
                type="button"
                onClick={() => disconnect()}
                title="Disconnect wallet"
                className="p-1.5 border border-[#E2E4E9] text-[#475569] hover:text-[#0F172A] hover:bg-[#FAF9F6] transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
