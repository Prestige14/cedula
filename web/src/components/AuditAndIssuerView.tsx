import { useEffect, useState } from "react";
import {
  ExternalLink,
  Lock,
  PlusCircle,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import type { OfferingView } from "../hooks/useDeskData.ts";
import type { DeskReadinessController } from "../hooks/useDeskReadiness.ts";
import {
  CEDULA_BOND_ABI,
  CEDULA_BOND_BYTECODE,
  CEDULA_DESK_ABI,
} from "../lib/abis.ts";
import { BSC_TESTNET_CHAIN_ID, bscScanTx, CONTRACTS } from "../lib/contracts.ts";
import {
  formatAddress,
  formatBpsPct,
  formatUsd,
  isZeroHandle,
  lookupClearBigInt,
  parseUsdInput,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

interface AuditAndIssuerViewProps {
  offerings: OfferingView[];
  activeOffering?: OfferingView;
  deskOwner?: Address;
  readiness: DeskReadinessController;
  onSelectSeries: (seriesId: bigint) => void;
  onRefresh: () => void;
}

const CONFIDENTIALITY_MATRIX = [
  {
    field: "Competitive Yield Tick & Par",
    onChain: "FHE Ciphertext (euint8 + euint64)",
    postClearing: "Encrypted Forever",
    decryptors: "Bidder + Compliance Auditor",
  },
  {
    field: "35% Statutory Cap Enforcement",
    onChain: "Homomorphic FHE.min (No Revert)",
    postClearing: "Cap Flag Sealed",
    decryptors: "Bidder + Compliance Auditor",
  },
  {
    field: "16-Tick Aggregate Demand & Non-Comp",
    onChain: "Encrypted Accumulators (17 Handles)",
    postClearing: "KMS Public Proof (FHE.checkSignatures)",
    decryptors: "Public Market Results Sheet",
  },
  {
    field: "Individual Settlement (cBOND + Refund)",
    onChain: "Uniform Call Graph (ERC-7984)",
    postClearing: "Zero Winner/Loser Leak",
    decryptors: "Bidder (via EIP-712 Permit)",
  },
  {
    field: "Overnight Repo Collateral & Cash",
    onChain: "ERC-7984 Ciphertext Escrow",
    postClearing: "Encrypted Position Lifecycle",
    decryptors: "Borrower Only",
  },
];

export function AuditAndIssuerView({
  offerings,
  activeOffering,
  deskOwner,
  readiness,
  onSelectSeries,
  onRefresh,
}: AuditAndIssuerViewProps) {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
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
    escrowed: bigint;
    wonPar: bigint;
    refund: bigint;
  } | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [newName, setNewName] = useState(
    "Cedula 13-Week Commercial Paper Note 2027C"
  );
  const [newSymbol, setNewSymbol] = useState("CDL-13W-27C");
  const [newAmountStr, setNewAmountStr] = useState("1000000");
  const [newTermDays, setNewTermDays] = useState("91");
  const [newBaseRateBps, setNewBaseRateBps] = useState("425");
  const [newStepBps, setNewStepBps] = useState("5");
  const [newCloseHours, setNewCloseHours] = useState("720");
  const [newHaircutBps, setNewHaircutBps] = useState("200");
  const [newRepoRateBps, setNewRepoRateBps] = useState("480");
  const [newAuditor, setNewAuditor] = useState<string>(CONTRACTS.smokeDealer);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  useEffect(() => {
    setAuditResult(null);
    setAuditError(null);
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, [readiness.address, readiness.chainId, activeOffering?.seriesId]);

  if (!activeOffering) {
    return (
      <div className="desk-card p-10 text-center font-mono text-xs text-[#64748B]">
        No offering loaded for compliance audit.
      </div>
    );
  }

  const parsedNewAmt = parseUsdInput(newAmountStr);
  const previewBase = Number(newBaseRateBps) || 0;
  const previewStep = Number(newStepBps) || 0;
  const previewMaxGrid = previewBase + 15 * previewStep;

  async function handleAuditorDecrypt() {
    if (!publicClient || !/^0x[0-9a-fA-F]{40}$/.test(auditTarget.trim())) {
      setAuditError("Enter a valid 20-byte dealer EVM address.");
      return;
    }
    const target = auditTarget.trim() as Address;
    setAuditError(null);
    setAuditResult(null);
    setBusy(true);
    try {
      await readiness.ensurePermit((msg) => setStatusMsg(msg));
      const [compH, nonCompH, tickH, escrowH, settlement] = await Promise.all([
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
          functionName: "getUserEscrowed",
          args: [activeOffering!.seriesId, target],
        }) as Promise<Hex>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getUserSettlement",
          args: [activeOffering!.seriesId, target],
        }) as Promise<readonly [Hex, Hex, boolean]>,
      ]);

      const handles = [
        compH,
        nonCompH,
        tickH,
        escrowH,
        settlement[0],
        settlement[1],
      ];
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
          escrowed: 0n,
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
        escrowed: lookupClearBigInt(rec, escrowH),
        wonPar: lookupClearBigInt(rec, settlement[0]),
        refund: lookupClearBigInt(rec, settlement[1]),
      });
      setStatusMsg(
        "Compliance audit record decrypted via selective FHE.allow ACL."
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuditError(
        `ACL Decryption Rejected: ${msg}. Only the bidder or designated auditor (${formatAddress(activeOffering!.auditor)}) can decrypt this record.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateOffering() {
    if (!walletClient || !publicClient || !readiness.address) return;
    const amt = parseUsdInput(newAmountStr);
    const termDays = Number(newTermDays);
    const baseRateBps = Number(newBaseRateBps);
    const tickStepBps = Number(newStepBps);
    const closeHours = Number(newCloseHours);
    const repoHaircutBps = Number(newHaircutBps);
    const repoRateBps = Number(newRepoRateBps);
    if (!amt || amt <= 0n || !/^0x[0-9a-fA-F]{40}$/.test(newAuditor.trim())) {
      setErrorMsg("Invalid offering amount or auditor address.");
      return;
    }

    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const block = await publicClient.getBlock();
      const now = BigInt(block.timestamp);
      const closeTs = now + BigInt(Math.max(1, closeHours)) * 3600n;
      const matTs = closeTs + BigInt(Math.max(1, termDays)) * 86_400n;

      setStatusMsg(`Step 1/2: Deploying new CedulaBond (${newSymbol})...`);
      const bondHash = await walletClient.deployContract({
        abi: CEDULA_BOND_ABI,
        bytecode: CEDULA_BOND_BYTECODE,
        args: [
          newName.trim(),
          newSymbol.trim(),
          "",
          readiness.address,
          CONTRACTS.cedulaDesk,
          matTs,
        ],
      });
      const bondReceipt = await publicClient.waitForTransactionReceipt({
        hash: bondHash,
      });
      if (!bondReceipt.contractAddress) {
        throw new Error("Missing deployed bond address.");
      }

      setStatusMsg("Step 2/2: Registering new offering on CedulaDesk...");
      const createHash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "createOffering",
        args: [
          {
            bondToken: bondReceipt.contractAddress,
            offeringAmount: amt,
            termDays,
            baseRateBps,
            tickStepBps,
            nonCompCapPerUser: amt / 4n,
            openTimestamp: now,
            closeTimestamp: closeTs,
            maturityTimestamp: matTs,
            repoHaircutBps,
            repoRateBps,
            auditor: newAuditor.trim() as Address,
          },
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash: createHash });
      setLastTxHash(createHash);
      const newNextId = (await publicClient.readContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "nextSeriesId",
      })) as bigint;
      setStatusMsg(
        `New live offering Series #${newNextId.toString()} (${newSymbol}) created.`
      );
      onRefresh();
      onSelectSeries(newNextId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to create offering."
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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left 7/12: Selective Disclosure Compliance Auditor + Confidentiality Matrix */}
      <div className="lg:col-span-7 space-y-4">
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E5EA] bg-[#FAF9F6] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                Zama FHEVM ACL Selective Disclosure
              </div>
              <h2 className="font-serif text-[20px] font-semibold text-[#0F172A] mt-0.5 inline-flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#065F46]" />
                Compliance Auditor Console
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={activeOffering.seriesId.toString()}
                onChange={(e) => onSelectSeries(BigInt(e.target.value))}
                className="desk-input px-2.5 py-1.5 font-mono text-[11px]"
              >
                {offerings.map((off) => (
                  <option key={off.seriesId.toString()} value={off.seriesId.toString()}>
                    #{off.seriesId.toString()} · {off.symbol} ({off.phase})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-xs text-[#475569] leading-relaxed">
              Every confidential bid grants targeted ACL access via{" "}
              <code className="font-mono text-[11px] bg-[#FAF9F6] border border-[#E4E5EA] px-1 py-0.5 rounded-[3px]">
                FHE.allow(handle, auditor)
              </code>
              . Regulators verify 31 CFR § 356.22 concentration compliance without exposing
              order books to rival dealers or public explorers.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="desk-subcard px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase text-[#64748B]">
                  Designated Series Auditor
                </div>
                <div className="font-num font-semibold text-[#0F172A] mt-0.5">
                  {formatAddress(activeOffering.auditor)}
                </div>
              </div>
              <div className="desk-subcard px-3.5 py-2.5">
                <div className="font-mono text-[10px] uppercase text-[#64748B]">
                  35% Statutory Award Limit
                </div>
                <div className="font-num font-semibold text-[#0F172A] mt-0.5">
                  {formatUsd(activeOffering.maxCompetitiveAward, 2)}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                  Target Dealer EVM Address
                </label>
                <button
                  type="button"
                  onClick={() => setAuditTarget(CONTRACTS.smokeDealer)}
                  className="text-[10px] font-mono text-[#065F46] hover:underline"
                >
                  Use Live Smoke Dealer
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
                className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] inline-flex items-center justify-center gap-2"
              >
                <Wallet className="w-3.5 h-3.5" />
                Connect Authorized Auditor or Bidder Wallet
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleAuditorDecrypt()}
                disabled={!readiness.onBscTestnet || busy}
                className="w-full rounded-[4px] bg-[#065F46] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#047857] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {busy
                  ? "Verifying ACL & Decrypting..."
                  : "Decrypt Dealer Compliance Record"}
              </button>
            )}

            {auditError && (
              <div className="rounded-[4px] p-3 border border-[#FECACA] bg-[#FEF2F2] text-[11px] font-mono text-[#991B1B] leading-relaxed">
                {auditError}
              </div>
            )}

            {auditResult && (
              <div className="rounded-[4px] border border-[#A7F3D0] bg-[#ECFDF5] p-4 text-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#A7F3D0]">
                  <span className="font-mono font-semibold text-[#065F46]">
                    Dealer Record: {formatAddress(auditResult.target)}
                  </span>
                  <span className="badge-verified">
                    {auditResult.compTotal <= activeOffering.maxCompetitiveAward
                      ? "35% Cap Compliant"
                      : "Exceeded"}
                  </span>
                </div>

                {/* Compliance Progress Bar */}
                <div className="space-y-1">
                  <div className="flex justify-between font-num text-[11px]">
                    <span className="text-[#475569]">Competitive Share of Offering</span>
                    <span className="font-semibold text-[#0F172A]">
                      {auditCompSharePct.toFixed(2)}% / 35.00%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-white border border-[#A7F3D0] overflow-hidden">
                    <div
                      className="h-full bg-[#065F46]"
                      style={{
                        width: `${Math.min(100, (auditCompSharePct / 35) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1 font-num">
                  <div>
                    <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                      Comp Total
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {formatUsd(auditResult.compTotal, 2)}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                      Non-Comp Bid
                    </span>
                    <span className="font-semibold text-[#0F172A]">
                      {formatUsd(auditResult.nonCompBid, 2)}
                    </span>
                  </div>
                  <div>
                    <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                      Last Bid Tick
                    </span>
                    <span className="text-[#0F172A]">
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
                    <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                      Settled cBOND / Refund
                    </span>
                    <span className="text-[#0F172A]">
                      {formatUsd(auditResult.wonPar, 2)} /{" "}
                      {formatUsd(auditResult.refund, 2)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Confidentiality Design Matrix */}
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E4E5EA] bg-[#FAF9F6] flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#0F172A]">
              Confidentiality Design Matrix
            </h3>
            <span className="badge-sealed">
              <Lock className="w-2.5 h-2.5" />
              Zero Individual Leakage
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E4E5EA] bg-white text-[10px] font-mono uppercase text-[#64748B]">
                  <th className="py-2.5 px-4 text-left font-medium">Data Element</th>
                  <th className="py-2.5 px-3 text-left font-medium">On-Chain State</th>
                  <th className="py-2.5 px-3 text-left font-medium">Post-Clearing</th>
                  <th className="py-2.5 px-4 text-left font-medium">Authorized Viewer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E5EA]">
                {CONFIDENTIALITY_MATRIX.map((row) => (
                  <tr key={row.field} className="bg-white">
                    <td className="py-2.5 px-4 font-medium text-[#0F172A]">
                      {row.field}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#92400E]">
                      {row.onChain}
                    </td>
                    <td className="py-2.5 px-3 text-[11px] text-[#334155]">
                      {row.postClearing}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-[#065F46] font-medium">
                      {row.decryptors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right 5/12: Issuer Desk (owner()-gated) */}
      <div className="lg:col-span-5 lg:sticky lg:top-20">
        <div className="desk-card overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E5EA] bg-[#FAF9F6] flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                Primary Issuance Administration
              </div>
              <h3 className="text-sm font-semibold text-[#0F172A] mt-0.5 inline-flex items-center gap-1.5">
                <PlusCircle className="w-3.5 h-3.5" />
                Issuer Desk
              </h3>
            </div>
            <span className={isOwner ? "badge-verified" : "badge-neutral"}>
              {isOwner ? "Owner Connected" : "Owner Only"}
            </span>
          </div>

          <div className="p-5 space-y-4">
            {!isOwner ? (
              <div className="desk-subcard p-4 space-y-2 text-xs">
                <div className="font-medium text-[#0F172A]">
                  Restricted to Authorized Desk Issuer
                </div>
                <p className="text-[11px] text-[#64748B] leading-relaxed">
                  Connected wallet is not{" "}
                  <code className="font-mono text-[10px]">CedulaDesk.owner()</code> (
                  <span className="font-num text-[#0F172A]">
                    {formatAddress(deskOwner)}
                  </span>
                  ). Connect the issuer deployer key to mint a new{" "}
                  <code className="font-mono text-[10px]">CedulaBond</code> series and
                  register an auction on-chain.
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                    1. Instrument Metadata
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Series Name"
                      className="desk-input col-span-2 px-2.5 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={newSymbol}
                      onChange={(e) => setNewSymbol(e.target.value)}
                      placeholder="Symbol"
                      className="desk-input px-2.5 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                    2. Offering &amp; 16-Tick Yield Grid
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Offering ($)
                      </label>
                      <input
                        type="text"
                        value={newAmountStr}
                        onChange={(e) => setNewAmountStr(e.target.value)}
                        className="desk-input w-full px-2.5 py-1.5 font-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Term Days
                      </label>
                      <input
                        type="text"
                        value={newTermDays}
                        onChange={(e) => setNewTermDays(e.target.value)}
                        className="desk-input w-full px-2.5 py-1.5 font-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Close (hrs)
                      </label>
                      <input
                        type="text"
                        value={newCloseHours}
                        onChange={(e) => setNewCloseHours(e.target.value)}
                        className="desk-input w-full px-2.5 py-1.5 font-num text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Base bps
                      </label>
                      <input
                        type="text"
                        value={newBaseRateBps}
                        onChange={(e) => setNewBaseRateBps(e.target.value)}
                        className="desk-input w-full px-2 py-1.5 font-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Step bps
                      </label>
                      <input
                        type="text"
                        value={newStepBps}
                        onChange={(e) => setNewStepBps(e.target.value)}
                        className="desk-input w-full px-2 py-1.5 font-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        HC bps
                      </label>
                      <input
                        type="text"
                        value={newHaircutBps}
                        onChange={(e) => setNewHaircutBps(e.target.value)}
                        className="desk-input w-full px-2 py-1.5 font-num text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#64748B] mb-1">
                        Repo bps
                      </label>
                      <input
                        type="text"
                        value={newRepoRateBps}
                        onChange={(e) => setNewRepoRateBps(e.target.value)}
                        className="desk-input w-full px-2 py-1.5 font-num text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#64748B]">
                    3. Designated Compliance Auditor
                  </label>
                  <input
                    type="text"
                    value={newAuditor}
                    onChange={(e) => setNewAuditor(e.target.value)}
                    className="desk-input w-full px-2.5 py-2 font-num text-[11px]"
                  />
                </div>

                {/* Live Derived Preview */}
                <div className="desk-subcard p-3 space-y-1 text-[11px] font-num">
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">Derived 16-Tick Grid</span>
                    <span className="text-[#0F172A] font-medium">
                      {formatBpsPct(previewBase, 2)} – {formatBpsPct(previewMaxGrid, 2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#64748B]">35% Cap / Non-Comp Cap</span>
                    <span className="text-[#0F172A]">
                      {parsedNewAmt
                        ? `${formatUsd((parsedNewAmt * 35n) / 100n, 0)} / ${formatUsd(parsedNewAmt / 4n, 0)}`
                        : "—"}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCreateOffering()}
                  disabled={!readiness.onBscTestnet || busy}
                  className="w-full rounded-[4px] bg-[#0F172A] text-white py-2.5 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                >
                  {busy
                    ? "Deploying Bond & Registering..."
                    : "Deploy Bond & Create New Offering"}
                </button>
              </div>
            )}

            {(statusMsg || errorMsg) && (
              <div
                className={`rounded-[4px] p-3 border text-[11px] font-mono space-y-1 ${
                  errorMsg
                    ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                    : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
                }`}
              >
                <div className="flex items-start gap-1.5 break-words">
                  {errorMsg && <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                  <span>{errorMsg || statusMsg}</span>
                </div>
                {lastTxHash && (
                  <a
                    href={bscScanTx(lastTxHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    View on BscScan Testnet
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
