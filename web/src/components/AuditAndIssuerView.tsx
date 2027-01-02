import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, Plus, Wallet } from "lucide-react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { usePublicClient } from "wagmi";
import type { OfferingView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import { useSeriesProofs } from "../hooks/useSeriesProofs.ts";
import { CEDULA_DESK_ABI } from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanAddress,
  CONTRACTS,
  SOURCIFY_CEDULA_DESK_URL,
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

const PRIVACY_GUARANTEES = [
  {
    item: "Bid rate & amount",
    detail: "Encrypted permanently; visible only to the bidder and designated auditor.",
  },
  {
    item: "35% bidder cap",
    detail: "Enforced privately on-chain without exposing the bidder's order size.",
  },
  {
    item: "Clearing results",
    detail: "Only aggregate demand totals are verified publicly at auction close.",
  },
  {
    item: "Settlement & financing",
    detail: "Note balances, refunds, and overnight collateral stay encrypted.",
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
  const seriesProofs = useSeriesProofs(activeOffering?.seriesId);

  const isOwner = Boolean(
    readiness.address &&
      deskOwner &&
      readiness.address.toLowerCase() === deskOwner.toLowerCase()
  );

  const isRoleSeparated = Boolean(
    activeOffering &&
      deskOwner &&
      activeOffering.auditor.toLowerCase() !== deskOwner.toLowerCase()
  );
  const defaultDemoBidder = isRoleSeparated
    ? CONTRACTS.independentDealer
    : CONTRACTS.smokeDealer;

  const [auditTarget, setAuditTarget] = useState<string>(
    CONTRACTS.independentDealer
  );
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
    setAuditTarget(defaultDemoBidder);
    setAuditResult(null);
    setAuditError(null);
    setStatusMsg(null);
  }, [
    readiness.address,
    readiness.chainId,
    activeOffering?.seriesId,
    defaultDemoBidder,
  ]);

  if (!activeOffering) {
    return (
      <div className="py-12 text-sm text-[#64748B]">
        No offering loaded for compliance review.
      </div>
    );
  }

  async function handleAuditorDecrypt() {
    if (!publicClient || !/^0x[0-9a-fA-F]{40}$/.test(auditTarget.trim())) {
      setAuditError("Enter a valid wallet address.");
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
        "Verifying bidder compliance record",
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
      setStatusMsg("Compliance record verified.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuditError(
        `Access denied (${msg}). Only the bidder or designated auditor (${formatAddress(activeOffering!.auditor)}) can view this record.`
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
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#E5E7EB]">
        <div>
          <h1 className="font-serif text-[32px] sm:text-[36px] font-medium text-[#0F172A] leading-tight">
            Compliance &amp; Privacy
          </h1>
          <p className="text-[16px] text-[#475569] mt-2">
            Selective regulatory verification without exposing private dealer bids.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenIssuerModal}
          className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white h-10 px-4 text-sm font-medium text-[#0F172A] hover:border-[#162B4D] transition-colors"
        >
          <Plus className="w-4 h-4" />
          {isOwner ? "New Issuance" : "Launch Demo Series"}
        </button>
      </div>

      {/* Balanced Open 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
        {/* Left: Selective Disclosure Verification */}
        <div className="lg:col-span-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[18px] font-semibold text-[#0F172A]">
              Selective Disclosure Verification
            </h2>
            <select
              value={activeOffering.seriesId.toString()}
              onChange={(e) => onSelectSeries(BigInt(e.target.value))}
              className="field-input px-3 h-9 text-sm"
            >
              {offerings.map((off) => (
                <option key={off.seriesId.toString()} value={off.seriesId.toString()}>
                  {off.symbol} ({off.phase})
                </option>
              ))}
            </select>
          </div>

          <p className="text-[15px] text-[#475569] leading-relaxed">
            Each bid grants read permission solely to the bidder and the offering&apos;s designated auditor. Auditors can confirm concentration limits without exposing the order book to competing institutions.
          </p>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-6 py-4 border-y border-[#E5E7EB]">
              <div>
                <div className="text-sm text-[#64748B]">Designated auditor</div>
                <div className="font-num text-[15px] font-semibold text-[#0F172A] mt-1">
                  {formatAddress(activeOffering.auditor)}
                </div>
              </div>
              <div>
                <div className="text-sm text-[#64748B]">35% bidder limit</div>
                <div className="font-num text-[15px] font-semibold text-[#0F172A] mt-1">
                  {formatUsd(activeOffering.maxCompetitiveAward, 2)}
                </div>
              </div>
            </div>
            {deskOwner &&
            activeOffering.auditor.toLowerCase() === deskOwner.toLowerCase() ? (
              <p className="text-sm text-[#92400E] bg-[#FFFBEB] rounded-lg px-3.5 py-2.5 leading-snug">
                Testnet demo configuration: issuer and auditor share one address. Production requires distinct multisig signers.
              </p>
            ) : (
              <p className="text-sm text-[#047857] font-medium">
                Independent auditor verified — distinct from issuer wallet.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label className="text-[#475569]">Bidder wallet address</label>
              <button
                type="button"
                onClick={() => setAuditTarget(defaultDemoBidder)}
                className="text-[#162B4D] font-medium hover:underline"
              >
                Use demo bidder
              </button>
            </div>
            <input
              type="text"
              value={auditTarget}
              onChange={(e) => setAuditTarget(e.target.value)}
              className="field-input w-full px-4 h-11 font-num text-[15px]"
            />
          </div>

          {!readiness.isConnected ? (
            <button
              type="button"
              onClick={readiness.connectWallet}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Wallet className="w-4 h-4" />
              Connect Auditor Wallet
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleAuditorDecrypt()}
              disabled={!readiness.onBscTestnet || busy}
              className="w-full h-12 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-[16px] font-medium disabled:opacity-40 transition-colors"
            >
              {busy ? "Verifying permissions..." : "Verify Bidder Record"}
            </button>
          )}

          {statusMsg && !auditError && (
            <div className="rounded-lg p-3.5 bg-[#ECFDF5] text-sm text-[#047857]">
              {statusMsg}
            </div>
          )}

          {auditError && (
            <div className="rounded-lg p-3.5 bg-[#FEF2F2] text-sm text-[#991B1B] leading-relaxed">
              {auditError}
            </div>
          )}

          {auditResult && (
            <div className="pt-5 border-t border-[#E5E7EB] space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="font-num font-semibold text-[#0F172A]">
                  {formatAddress(auditResult.target)}
                </span>
                <span
                  className={`font-medium ${
                    auditResult.compTotal <= activeOffering.maxCompetitiveAward
                      ? "text-[#047857]"
                      : "text-[#B45309]"
                  }`}
                >
                  {auditResult.compTotal <= activeOffering.maxCompetitiveAward
                    ? "Within 35% cap"
                    : "Exceeded"}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-[#64748B] block">Competitive share</span>
                  <span className="font-num font-semibold text-[#0F172A]">
                    {auditCompSharePct.toFixed(2)}%
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Competitive total</span>
                  <span className="font-num font-semibold text-[#0F172A]">
                    {formatUsd(auditResult.compTotal, 2)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Non-competitive</span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(auditResult.nonCompBid, 2)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Submitted bid rate</span>
                  <span className="font-num text-[#0F172A]">
                    {formatBpsPct(
                      activeOffering.baseRateBps +
                        Number(auditResult.lastTick) * activeOffering.tickStepBps,
                      2
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Note allocation</span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(auditResult.wonPar, 2)}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] block">Refund issued</span>
                  <span className="font-num text-[#047857]">
                    {formatUsd(auditResult.refund, 2)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Plain-English Privacy Guarantees */}
        <div className="lg:col-span-6 space-y-4">
          <h2 className="text-[18px] font-semibold text-[#0F172A]">
            Privacy Guarantees
          </h2>
          <div className="divide-y divide-[#E5E7EB] border-t border-[#E5E7EB]">
            {PRIVACY_GUARANTEES.map((row) => (
              <div
                key={row.item}
                className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 text-[15px]"
              >
                <div className="sm:col-span-5 font-medium text-[#0F172A]">
                  {row.item}
                </div>
                <div className="sm:col-span-7 text-[#475569] leading-relaxed">
                  {row.detail}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Collapsible Mainnet Readiness & On-Chain Proofs */}
      <details className="group border-t border-[#E5E7EB] pt-6">
        <summary className="list-none flex items-center justify-between cursor-pointer text-[15px] font-medium text-[#334155] hover:text-[#162B4D]">
          <span>Mainnet Readiness &amp; On-Chain Proofs</span>
          <ChevronDown className="w-4 h-4 text-[#64748B] transition-transform group-open:rotate-180" />
        </summary>

        <div className="pt-5 space-y-6">
          <p className="text-[15px] text-[#475569] max-w-2xl leading-relaxed">
            Built on Zama FHEVM v0.14 and ERC-7984 confidential tokens deployed on BNB Smart Chain Testnet (Chain ID 97). Aggregate demand totals are verified on-chain via threshold KMS signatures.
          </p>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Path to Mainnet
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-2 text-sm text-[#475569] list-disc pl-5">
              <li>Multisig role separation across Issuer, Auditor, and Liquidity Admin</li>
              <li>Replace testnet wrappers with canonical audited ERC-7984 stablecoins</li>
              <li>Automated keepers for auction clearing and overdue repo liquidation</li>
              <li>EIP-170 runtime verified (23,332B / 24,576B) &amp; 31 CFR Part 356 golden vector (6/6 tests, 0 discrepancy)</li>
            </ul>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 text-[15px]">
            {[
              {
                label: "Cedula Desk",
                value: formatAddress(CONTRACTS.cedulaDesk),
                href: bscScanAddress(CONTRACTS.cedulaDesk),
              },
              {
                label: "Verified Source (Sourcify)",
                value: "Full match",
                href: SOURCIFY_CEDULA_DESK_URL,
              },
              {
                label: "Confidential USDC",
                value: formatAddress(CONTRACTS.officialCUSDCMock),
                href: bscScanAddress(CONTRACTS.officialCUSDCMock),
              },
              {
                label: "Underlying USDC",
                value: formatAddress(CONTRACTS.officialUSDCMock),
                href: bscScanAddress(CONTRACTS.officialUSDCMock),
              },
              {
                label: `Clearing Proof (${activeOffering.symbol})`,
                value: seriesProofs.clearingTx ? "View transaction" : "Pending clearing",
                href: seriesProofs.clearingTx,
              },
              {
                label: `Settlement Proof (${activeOffering.symbol})`,
                value: seriesProofs.settlementTx ? "View transaction" : "Not settled yet",
                href: seriesProofs.settlementTx,
              },
              {
                label: `Financing Proof (${activeOffering.symbol})`,
                value: seriesProofs.repoTx ? "View transaction" : "No financing yet",
                href: seriesProofs.repoTx,
              },
              {
                label: `Redemption Proof (${activeOffering.symbol})`,
                value: seriesProofs.redemptionTx ? "View transaction" : "At maturity",
                href: seriesProofs.redemptionTx,
              },
            ].map((item) =>
              item.href ? (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  className="py-3.5 border-b border-[#F1F5F9] flex items-center justify-between gap-3 hover:text-[#162B4D] transition-colors"
                >
                  <span className="text-[#64748B]">{item.label}</span>
                  <span className="inline-flex items-center gap-1.5 font-num font-medium text-[#0F172A] shrink-0">
                    {item.value}
                    <ExternalLink className="w-3.5 h-3.5 text-[#64748B]" />
                  </span>
                </a>
              ) : (
                <div
                  key={item.label}
                  className="py-3.5 border-b border-[#F1F5F9] flex items-center justify-between gap-3"
                >
                  <span className="text-[#64748B]">{item.label}</span>
                  <span className="text-[#94A3B8] shrink-0">{item.value}</span>
                </div>
              )
            )}
          </div>
        </div>
      </details>
    </div>
  );
}
