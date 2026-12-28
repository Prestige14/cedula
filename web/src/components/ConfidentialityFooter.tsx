import { ExternalLink } from "lucide-react";
import { bscScanAddress, CONTRACTS, DEPLOYMENT_TX_LINKS } from "../lib/contracts.ts";

export function ConfidentialityFooter() {
  return (
    <footer className="border-t border-[#E2E4E9] bg-white mt-8">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px]">
        <div>
          <div className="font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-1.5">
            Confidentiality Guarantee
          </div>
          <p className="text-[#475569] leading-relaxed">
            Individual competitive yield ticks, tender par sizes, 35% statutory cap flags,
            allocations, and repo collateral sizes remain encrypted as FHEVM ciphertexts
            forever. Only post-close aggregate tick totals are decrypted via KMS threshold proof.
          </p>
        </div>

        <div>
          <div className="font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-1.5">
            Verified BSC Testnet Contracts (Chain 97)
          </div>
          <div className="font-mono text-[#475569] space-y-1">
            <a href={bscScanAddress(CONTRACTS.cedulaDesk)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              CedulaDesk: {CONTRACTS.cedulaDesk.slice(0, 10)}…{CONTRACTS.cedulaDesk.slice(-6)}
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <a href={bscScanAddress(CONTRACTS.officialCUSDCMock)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              cUSDCMock (Official Zama): {CONTRACTS.officialCUSDCMock.slice(0, 10)}…{CONTRACTS.officialCUSDCMock.slice(-6)}
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <a href={bscScanAddress(CONTRACTS.officialUSDCMock)} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              USDCMock (ERC-20): {CONTRACTS.officialUSDCMock.slice(0, 10)}…{CONTRACTS.officialUSDCMock.slice(-6)}
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
        </div>

        <div>
          <div className="font-mono uppercase tracking-[0.06em] text-[#0F172A] font-semibold mb-1.5">
            Live KMS &amp; Repo Proof Transactions
          </div>
          <div className="font-mono text-[#475569] space-y-1">
            <a href={DEPLOYMENT_TX_LINKS.finalizeClearingSeries1} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              Series #1 Finalize Clearing (FHE.checkSignatures)
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <a href={DEPLOYMENT_TX_LINKS.settleTenderSeries1} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              Series #1 Uniform Settlement
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
            <a href={DEPLOYMENT_TX_LINKS.openRepoSeries1} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-[#0F172A]">
              Overnight Repo Open &amp; Repay Proof
              <ExternalLink className="w-2.5 h-2.5" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
