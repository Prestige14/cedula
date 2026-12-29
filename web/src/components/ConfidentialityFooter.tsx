import { ExternalLink } from "lucide-react";
import { bscScanAddress, CONTRACTS, DEPLOYMENT_TX_LINKS } from "../lib/contracts.ts";

export function ConfidentialityFooter() {
  return (
    <footer className="border-t border-[#E4E5EA] bg-white mt-8">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-serif text-sm font-semibold text-[#0F172A]">
            Cedula
          </span>
          <span className="text-[#CBD5E1]">·</span>
          <span>
            Confidential primary issuance &amp; overnight repo on BNB Smart Chain Testnet (powered by Zama FHEVM)
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <a
            href={bscScanAddress(CONTRACTS.cedulaDesk)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors"
          >
            Desk Contract
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors"
          >
            cUSDCMock
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors"
          >
            KMS Proof Tx
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </footer>
  );
}
