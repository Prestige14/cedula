import { useEffect, useState } from "react";
import {
  ExternalLink,
  Plus,
  Scale,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { usePublicClient } from "wagmi";
import type { OfferingView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { CEDULA_DESK_ABI } from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanAddress,
  CONTRACTS,
  DEPLOYMENT_TX_LINKS,
} from "../lib/contracts.ts";
import {
  formatAddress,
  formatBpsPct,
  formatUsd,
  isZeroHandle,
  lookupClearBigInt,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

interface AuditAndIssuerViewProps {
  offerings: OfferingView[];
  activeOffering?: OfferingView;
  deskOwner?: Address;
  readiness: DeskReadinessController;
  onSelectSeries: (seriesId: bigint) => void;
  onOpenIssuerModal: () => void;
}

const CONFIDENTIALITY_MATRIX = [
  {
    field: "Competitive yield tick & par size",
    onChain: "Encrypted (euint8 + euint64)",
    postClearing: "Encrypted forever",
    decryptors: "Bidder + auditor",
  },
  {
    field: "35% statutory cap enforcement",
    onChain: "Homomorphic FHE.min",
    postClearing: "Flag sealed",
    decryptors: "Bidder + auditor",
  },
  {
    field: "16-tick aggregate demand & non-comp",
    onChain: "17 encrypted accumulators",
    postClearing: "KMS proof (FHE.checkSignatures)",
    decryptors: "Public results sheet",
  },
  {
    field: "Settlement (cBOND + refund)",
    onChain: "Uniform call graph (ERC-7984)",
    postClearing: "No win/loss leak",
    decryptors: "Bidder only",
  },
  {
    field: "Overnight repo collateral & cash",
    onChain: "ERC-7984 ciphertext escrow",
    postClearing: "Encrypted lifecycle",
    decryptors: "Borrower only",
  },
];

export function AuditAndIssuerView({
  offerings,
  activeOffering,
  deskOwner,
  readiness,
  onSelectSeries,
  onOpenIssuerModal,
}: AuditAndIssuerViewProps) {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const sdk = useZamaSDK();

  const isOwner = Boolean(
    readiness.address &&
      deskOwner &&
      readiness.address.toLowerCase() === deskOwner.toLowerCase()
  );

  const [auditTarget, setAuditTarget] = useState<string>(CONTRACTS.smokeDealer);
  const [auditResult, setAuditResult] = useState<{
    target: string;
    compTotal: bigint;
    nonCompBid: bigint;
    lastTick: bigint;
    wonPar: bigint;
    refund: bigint;
  } | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setAuditResult(null);
    setAuditError(null);
    setStatusMsg(null);
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  if (!activeOffering) {
    return (
      <div className="desk-card p-10 text-center text-xs text-[#64748B]">
        No offering loaded for transparency review.
      </div>
    );
  }

  async function handleAuditorDecrypt() {
    if (!publicClient || !/^0x[0-9a-fA-F]{40}$/.test(auditTarget.trim())) {
      setAuditError("Enter a valid dealer EVM address.");
      return;
    }
    const target = auditTarget.trim() as Address;
    setAuditError(null);
    setAuditResult(null);
    setBusy(true);
    try {
      await readiness.ensurePermit((msg) => setStatusMsg(msg));
      const [compH, nonCompH, tickH, settlement] = await Promise.all([
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getUserCompTotal",
          args: [activeOffering!.seriesId, target],
        }) as Promise<Hex>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getUserNonCompBid",
          args: [activeOffering!.seriesId, target],
        }) as Promise<Hex>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getUserLastBidTick",
          args: [activeOffering!.seriesId, target],
        }) as Promise<Hex>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getUserSettlement",
          args: [activeOffering!.seriesId, target],
        }) as Promise<readonly [Hex, Hex, boolean]>,
      ]);

      const handles = [compH, nonCompH, tickH, settlement[0], settlement[1]];
      const inputs = handles
        .filter((h) => !isZeroHandle(h))
        .map((encryptedValue) => ({
          encryptedValue,
          contractAddress: CONTRACTS.cedulaDesk,
        }));

      if (inputs.length === 0) {
        setAuditResult({
          target,
          compTotal: 0n,
          nonCompBid: 0n,
          lastTick: 0n,
          wonPar: 0n,
          refund: 0n,
        });
        return;
      }

      const clearMap = await withRelayerBackoff(
        "Decrypting dealer compliance record",
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 60_000 }
      );
      const rec = clearMap as Record<string, unknown>;
      setAuditResult({
        target,
        compTotal: lookupClearBigInt(rec, compH),
        nonCompBid: lookupClearBigInt(rec, nonCompH),
        lastTick: lookupClearBigInt(rec, tickH),
        wonPar: lookupClearBigInt(rec, settlement[0]),
        refund: lookupClearBigInt(rec, settlement[1]),
      });
      setStatusMsg("Compliance record verified via selective FHE.allow ACL.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuditError(
        `Access denied: ${msg}. Only the bidder or designated auditor (${formatAddress(activeOffering!.auditor)}) can decrypt this record.`
      );
    } finally {
      setBusy(false);
    }
  }

  const auditCompSharePct =
    auditResult && activeOffering.offeringAmount > 0n
      ? (Number(auditResult.compTotal) * 100) /
        Number(activeOffering.offeringAmount)
      : 0;

  return (
    <div className="space-y-5">
      {/* Clean Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-[26px] font-semibold text-[#0F172A] leading-tight">
            Transparency &amp; Audit
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Selective regulatory disclosure, cryptographic architecture, and verified BSC Testnet proofs.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenIssuerModal}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:border-[#0F172A] transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          {isOwner ? "New Issuance" : "Launch Demo Series (Issuer)"}
        </button>
      </div>

      {/* Balanced 2-Column Institutional Disclosure Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 6/12: Compliance Auditor Console */}
        <div className="lg:col-span-6 desk-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E5EA] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#065F46]" />
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Compliance auditor console
              </h2>
            </div>

            <select
              value={activeOffering.seriesId.toString()}
              onChange={(e) => onSelectSeries(BigInt(e.target.value))}
              className="desk-input px-2.5 py-1.5 text-xs"
            >
              {offerings.map((off) => (
                <option key={off.seriesId.toString()} value={off.seriesId.toString()}>
                  {off.symbol} ({off.phase})
                </option>
              ))}
            </select>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs text-[#64748B] leading-relaxed">
              Every bid grants selective ACL access via{" "}
              <code className="font-mono text-[11px] bg-[#FAF9F6] border border-[#E4E5EA] px-1 py-0.5 rounded-[3px] text-[#0F172A]">
                FHE.allow(handle, auditor)
              </code>
              . Authorized auditors verify 35% concentration cap compliance without
              revealing order books to rival dealers.
            </p>

            <div className="grid grid-cols-2 border border-[#E4E5EA] rounded-[6px] divide-x divide-[#E4E5EA] bg-[#FAF9F6]/60 text-xs">
              <div className="px-4 py-3">
                <span className="text-[#64748B] block">Designated auditor</span>
                <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                  {formatAddress(activeOffering.auditor)}
                </span>
              </div>
              <div className="px-4 py-3">
                <span className="text-[#64748B] block">35% statutory limit</span>
                <span className="font-num font-semibold text-[#0F172A] mt-0.5 block">
                  {formatUsd(activeOffering.maxCompetitiveAward, 2)}
                </span>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#475569]">
                  Dealer address
                </label>
                <button
                  type="button"
                  onClick={() => setAuditTarget(CONTRACTS.smokeDealer)}
                  className="text-xs font-medium text-[#065F46] hover:underline"
                >
                  Load sample dealer
                </button>
              </div>
              <input
                type="text"
                value={auditTarget}
                onChange={(e) => setAuditTarget(e.target.value)}
                className="desk-input w-full px-3 py-2.5 font-num text-xs"
              />
            </div>

            {!readiness.isConnected ? (
              <button
                type="button"
                onClick={readiness.connectWallet}
                className="w-full rounded-[6px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Auditor or Bidder Wallet
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleAuditorDecrypt()}
                disabled={!readiness.onBscTestnet || busy}
                className="w-full rounded-[6px] bg-[#065F46] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#047857] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {busy ? "Verifying ACL..." : "Decrypt Compliance Record"}
              </button>
            )}

            {statusMsg && !auditError && (
              <div className="rounded-[6px] p-3 border border-[#A7F3D0] bg-[#ECFDF5] text-xs text-[#065F46]">
                {statusMsg}
              </div>
            )}

            {auditError && (
              <div className="rounded-[6px] p-3 border border-[#FECACA] bg-[#FEF2F2] text-xs text-[#991B1B] leading-relaxed">
                {auditError}
              </div>
            )}

            {auditResult && (
              <div className="rounded-[6px] border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#A7F3D0]">
                  <span className="font-num font-semibold text-[#065F46]">
                    {formatAddress(auditResult.target)}
                  </span>
                  <span className="badge-verified">
                    {auditResult.compTotal <= activeOffering.maxCompetitiveAward
                      ? "35% cap compliant"
                      : "Exceeded"}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Competitive share</span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {auditCompSharePct.toFixed(2)}% / 35.00%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white overflow-hidden">
                    <div
                      className="h-full bg-[#065F46]"
                      style={{
                        width: `${Math.min(100, (auditCompSharePct / 35) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-[#64748B] block">Competitive total</span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {formatUsd(auditResult.compTotal, 2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Non-competitive</span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {formatUsd(auditResult.nonCompBid, 2)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Last bid tick</span>
                    <span className="font-num text-[#0F172A]">
                      Tick #{auditResult.lastTick.toString()} (
                      {formatBpsPct(
                        activeOffering.baseRateBps +
                          Number(auditResult.lastTick) * activeOffering.tickStepBps,
                        3
                      )}
                      )
                    </span>
                  </div>
                  <div>
                    <span className="text-[#64748B] block">Settled / refund</span>
                    <span className="font-num text-[#0F172A]">
                      {formatUsd(auditResult.wonPar, 2)} / {formatUsd(auditResult.refund, 2)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right 6/12: Confidentiality Design Matrix & Verified Proof Registry */}
        <div className="lg:col-span-6 space-y-5">
          <div className="desk-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E5EA]">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Cryptographic privacy matrix
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                What stays encrypted on-chain vs what is verified publicly at clearing.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E5EA] bg-[#FAF9F6]/70 text-[#64748B]">
                    <th className="py-2.5 px-4 text-left font-medium">Data element</th>
                    <th className="py-2.5 px-3 text-left font-medium">On-chain state</th>
                    <th className="py-2.5 px-4 text-left font-medium">Authorized viewer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E5EA]">
                  {CONFIDENTIALITY_MATRIX.map((row) => (
                    <tr key={row.field} className="bg-white">
                      <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                        {row.field}
                      </td>
                      <td className="py-2.5 px-3 text-[#475569]">
                        <div className="font-num text-[11px]">{row.onChain}</div>
                        <div className="text-[10px] text-[#94A3B8]">{row.postClearing}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#065F46] font-medium">
                        {row.decryptors}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="desk-card overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E4E5EA]">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Verified contracts &amp; KMS proofs (BSC Testnet 97)
              </h2>
            </div>
            <div className="divide-y divide-[#E4E5EA] text-xs">
              {[
                {
                  label: "CedulaDesk (auction & repo engine)",
                  value: formatAddress(CONTRACTS.cedulaDesk),
                  href: bscScanAddress(CONTRACTS.cedulaDesk),
                },
                {
                  label: "cUSDCMock (official Zama ERC-7984)",
                  value: formatAddress(CONTRACTS.officialCUSDCMock),
                  href: bscScanAddress(CONTRACTS.officialCUSDCMock),
                },
                {
                  label: "USDCMock (underlying ERC-20)",
                  value: formatAddress(CONTRACTS.officialUSDCMock),
                  href: bscScanAddress(CONTRACTS.officialUSDCMock),
                },
                {
                  label: "Series #1 KMS clearing proof (FHE.checkSignatures)",
                  value: "Tx proof",
                  href: DEPLOYMENT_TX_LINKS.finalizeClearingSeries1,
                },
                {
                  label: "Series #1 uniform settlement",
                  value: "Tx proof",
                  href: DEPLOYMENT_TX_LINKS.settleTenderSeries1,
                },
                {
                  label: "Series #1 overnight repo open & repay",
                  value: "Tx proof",
                  href: DEPLOYMENT_TX_LINKS.openRepoSeries1,
                },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors"
                >
                  <span className="text-[#475569]">{item.label}</span>
                  <span className="inline-flex items-center gap-1 font-num font-medium text-[#0F172A] shrink-0">
                    {item.value}
                    <ExternalLink className="w-3 h-3 text-[#64748B]" />
                  </span>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
