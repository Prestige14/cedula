import { useEffect, useState } from "react";
import { ExternalLink, PlusCircle, ShieldAlert, X } from "lucide-react";
import type { Address } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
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
  parseUsdInput,
} from "../lib/treasuryMath.ts";

interface IssuerModalProps {
  open: boolean;
  onClose: () => void;
  deskOwner?: Address;
  readiness: DeskReadinessController;
  onSelectSeries: (seriesId: bigint) => void;
  onRefresh: () => void;
}

export function IssuerModal({
  open,
  onClose,
  deskOwner,
  readiness,
  onSelectSeries,
  onRefresh,
}: IssuerModalProps) {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();

  const isOwner = Boolean(
    readiness.address &&
      deskOwner &&
      readiness.address.toLowerCase() === deskOwner.toLowerCase()
  );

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
  const [newAuditor, setNewAuditor] = useState<string>("");

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const parsedNewAmt = parseUsdInput(newAmountStr);
  const previewBase = Number(newBaseRateBps) || 0;
  const previewStep = Number(newStepBps) || 0;
  const previewMaxGrid = previewBase + 15 * previewStep;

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
      setErrorMsg("Enter a valid offering amount and auditor address.");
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

      setStatusMsg(`Step 1/2: Deploying bond contract (${newSymbol})...`);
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
      setStatusMsg(`Created Series #${newNextId.toString()} (${newSymbol}).`);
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/40 backdrop-blur-[1px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-white border border-[#E5E7EB] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <PlusCircle className="w-4 h-4 text-[#162B4D]" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#0F172A]">
                New Primary Issuance
              </h3>
              <p className="text-sm text-[#64748B]">
                Deploy a confidential discount note series and register it on-chain
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {!isOwner ? (
            <div className="rounded-lg bg-[#F8FAFC] border border-[#E5E7EB] p-4 text-sm space-y-1.5">
              <div className="font-medium text-[#0F172A]">
                Issuer wallet required
              </div>
              <p className="text-sm text-[#64748B] leading-relaxed">
                New series can only be registered by the desk owner address (
                <span className="font-num text-[#0F172A]">
                  {formatAddress(deskOwner)}
                </span>
                ). Connect that wallet on BNB Smart Chain Testnet to launch a new
                issuance.
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Series name
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      className="field-input w-full px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Symbol
                    </label>
                    <input
                      type="text"
                      value={newSymbol}
                      onChange={(e) => setNewSymbol(e.target.value)}
                      className="field-input w-full px-3 py-2 font-num text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Offering par ($)
                    </label>
                    <input
                      type="text"
                      value={newAmountStr}
                      onChange={(e) => setNewAmountStr(e.target.value)}
                      className="field-input w-full px-3 py-2 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Term (days)
                    </label>
                    <input
                      type="text"
                      value={newTermDays}
                      onChange={(e) => setNewTermDays(e.target.value)}
                      className="field-input w-full px-3 py-2 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Bidding (hours)
                    </label>
                    <input
                      type="text"
                      value={newCloseHours}
                      onChange={(e) => setNewCloseHours(e.target.value)}
                      className="field-input w-full px-3 py-2 font-num text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Base (bps)
                    </label>
                    <input
                      type="text"
                      value={newBaseRateBps}
                      onChange={(e) => setNewBaseRateBps(e.target.value)}
                      className="field-input w-full px-2.5 py-2 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Step (bps)
                    </label>
                    <input
                      type="text"
                      value={newStepBps}
                      onChange={(e) => setNewStepBps(e.target.value)}
                      className="field-input w-full px-2.5 py-2 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Haircut
                    </label>
                    <input
                      type="text"
                      value={newHaircutBps}
                      onChange={(e) => setNewHaircutBps(e.target.value)}
                      className="field-input w-full px-2.5 py-2 font-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[#475569] mb-1">
                      Repo (bps)
                    </label>
                    <input
                      type="text"
                      value={newRepoRateBps}
                      onChange={(e) => setNewRepoRateBps(e.target.value)}
                      className="field-input w-full px-2.5 py-2 font-num text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#475569] mb-1">
                    Designated compliance auditor
                  </label>
                  <input
                    type="text"
                    value={newAuditor}
                    onChange={(e) => setNewAuditor(e.target.value)}
                    placeholder="0x... (independent compliance auditor address)"
                    className="field-input w-full px-3 py-2 font-num text-sm"
                  />
                  {readiness.address &&
                    newAuditor.trim().toLowerCase() ===
                      readiness.address.toLowerCase() && (
                      <p className="mt-1.5 text-sm text-[#92400E] bg-[#FFFBEB] rounded-lg px-3 py-2 leading-snug">
                        Role separation notice: this matches the issuer wallet. In production, assign an independent compliance auditor address.
                      </p>
                    )}
                </div>
              </div>

              <div className="py-3.5 border-y border-[#E5E7EB] text-sm space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Rate range</span>
                  <span className="font-num font-medium text-[#0F172A]">
                    {formatBpsPct(previewBase, 2)} – {formatBpsPct(previewMaxGrid, 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">35% limit / Non-comp cap</span>
                  <span className="font-num text-[#0F172A]">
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
                className="w-full h-11 rounded-lg bg-[#162B4D] hover:bg-[#0F1F3A] text-white text-sm font-medium disabled:opacity-40 transition-colors"
              >
                {busy
                  ? "Deploying note & registering..."
                  : "Deploy Note & Launch Offering"}
              </button>
            </>
          )}

          {(statusMsg || errorMsg) && (
            <div
              className={`rounded-lg p-3.5 text-sm space-y-1 ${
                errorMsg
                  ? "bg-[#FEF2F2] text-[#991B1B]"
                  : "bg-[#ECFDF5] text-[#047857]"
              }`}
            >
              <div className="flex items-start gap-1.5 break-words">
                {errorMsg && <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{errorMsg || statusMsg}</span>
              </div>
              {lastTxHash && (
                <a
                  href={bscScanTx(lastTxHash)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 underline font-medium"
                >
                  View transaction
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
