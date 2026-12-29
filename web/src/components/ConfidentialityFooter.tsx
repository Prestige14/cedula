import { ExternalLink, ShieldCheck } from "lucide-react";
import { bscScanAddress, CONTRACTS, DEPLOYMENT_TX_LINKS } from "../lib/contracts.ts";
import { formatAddress } from "../lib/treasuryMath.ts";

export function ConfidentialityFooter() {
  return (
    <footer className="border-t border-[#E4E5EA] bg-white mt-10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-[11px]">
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#065F46]" />
            Confidentiality Guarantee
          </div>
          <p className="text-[#64748B] leading-relaxed">
            Individual competitive yield ticks, tender par sizes, 35% statutory cap flags,
            allocations, and repo collateral remain encrypted as Zama FHEVM ciphertexts
            forever. Only post-close aggregate tick totals decrypt via KMS threshold proof.
          </p>
        </div>

        <div>
          <div className="font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-2">
            Verified BSC Testnet Contracts (Chain 97)
          </div>
          <div className="font-mono text-[#64748B] space-y-1.5">
            <a
              href={bscScanAddress(CONTRACTS.cedulaDesk)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 hover:text-[#0F172A] transition-colors"
            >
              <span>CedulaDesk</span>
              <span className="inline-flex items-center gap-1 font-num">
                {formatAddress(CONTRACTS.cedulaDesk)}
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </a>
            <a
              href={bscScanAddress(CONTRACTS.officialCUSDCMock)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 hover:text-[#0F172A] transition-colors"
            >
              <span>cUSDCMock (Official Zama)</span>
              <span className="inline-flex items-center gap-1 font-num">
                {formatAddress(CONTRACTS.officialCUSDCMock)}
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </a>
            <a
              href={bscScanAddress(CONTRACTS.officialUSDCMock)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 hover:text-[#0F172A] transition-colors"
            >
              <span>USDCMock (ERC-20)</span>
              <span className="inline-flex items-center gap-1 font-num">
                {formatAddress(CONTRACTS.officialUSDCMock)}
                <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </a>
          </div>
        </div>

        <div>
          <div className="font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-2">
            Live KMS &amp; Repo Proof Transactions
          </div>
          <div className="font-mono text-[#64748B] space-y-1.5">
            <a
              href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 hover:text-[#0F172A] transition-colors"
            >
              <span>Series #1 Finalize Clearing (FHE.checkSignatures)</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
            <a
              href={DEPLOYMENT_TX_LINKS.settleTenderSeries1}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 hover:text-[#0F172A] transition-colors"
            >
              <span>Series #1 Uniform Settlement</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
            <a
              href={DEPLOYMENT_TX_LINKS.openRepoSeries1}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 hover:text-[#0F172A] transition-colors"
            >
              <span>Overnight Repo Open &amp; Repay Proof</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
