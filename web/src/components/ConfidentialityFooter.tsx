import { ExternalLink } from "lucide-react";
import { bscScanAddress, CONTRACTS, DEPLOYMENT_TX_LINKS } from "../lib/contracts.ts";

export function ConfidentialityFooter() {
  return (
    <footer className="border-t border-[#E5E7EB] bg-white mt-16">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-[13px] text-[#64748B]">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-serif text-[16px] font-semibold text-[#0F172A]">
            Cedula
          </span>
          <span className="text-[#CBD5E1]">·</span>
          <span>Confidential Primary Issuance on BNB Testnet</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <a
            href={bscScanAddress(CONTRACTS.cedulaDesk)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#162B4D] transition-colors"
          >
            Desk Contract
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#162B4D] transition-colors"
          >
            Settlement Token
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[#162B4D] transition-colors"
          >
            Clearing Proof
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}
