import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Landmark,
  Lock,
  PlusCircle,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import {
  useEncrypt,
  useGrantPermit,
  useHasPermit,
  useZamaSDK,
} from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { useAccount, useChainId, usePublicClient, useWalletClient } from "wagmi";
import type {
  OfferingView,
  RepoPositionView,
  UserSeriesState,
} from "../hooks/useDeskData.ts";
import {
  CEDULA_BOND_ABI,
  CEDULA_BOND_BYTECODE,
  CEDULA_DESK_ABI,
} from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanTx,
  CONTRACTS,
  USD_UNIT,
} from "../lib/contracts.ts";
import {
  computeEstimatedCashCost,
  computeRepoPreview,
  computeTickMetrics,
  formatAddress,
  formatBpsPct,
  formatHandle,
  formatPricePer100,
  formatUsd,
  formatUtcDate,
  isZeroHandle,
  lookupClearBigInt,
  NUM_TICKS,
  parseUsdInput,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

type TicketTab = "competitive" | "noncomp" | "clearing" | "repo" | "auditor";

interface ExecutionTicketProps {
  activeOffering?: OfferingView;
  deskOwner?: Address;
  repoPositions: RepoPositionView[];
  seriesState?: UserSeriesState | null;
  selectedTick: number;
  onSelectTick: (tick: number) => void;
  onRefresh: () => void;
  onSelectSeries: (seriesId: bigint) => void;
}

export function ExecutionTicket({
  activeOffering,
  deskOwner,
  repoPositions,
  seriesState,
  selectedTick,
  onSelectTick,
  onRefresh,
  onSelectSeries,
}: ExecutionTicketProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
  const sdk = useZamaSDK();
  const encryptMutation = useEncrypt();
  const grantPermitMutation = useGrantPermit();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const isOwner = Boolean(
    address && deskOwner && address.toLowerCase() === deskOwner.toLowerCase()
  );

  const permitContracts = useMemo<Address[]>(() => {
    const list: Address[] = [CONTRACTS.cedulaDesk, CONTRACTS.officialCUSDCMock];
    if (activeOffering?.bondToken) list.push(activeOffering.bondToken);
    return list;
  }, [activeOffering?.bondToken]);

  const { data: hasPermit = false, refetch: refetchPermit } = useHasPermit(
    { contractAddresses: permitContracts },
    { enabled: Boolean(isConnected && onBscTestnet && address) }
  );

  const [tab, setTab] = useState<TicketTab>("competitive");
  const [compAmountStr, setCompAmountStr] = useState("100000");
  const [nonCompAmountStr, setNonCompAmountStr] = useState("50000");
  const [repoAmountStr, setRepoAmountStr] = useState("100000");
  const [repoDays, setRepoDays] = useState(1);
  const [poolFundStr, setPoolFundStr] = useState("200000");
  const [showFundPool, setShowFundPool] = useState(false);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  // Decrypted receipt & repo positions (strictly cleared on account/chain/series switch)
  const [decryptedReceipt, setDecryptedReceipt] = useState<{
    wonPar: bigint;
    refund: bigint;
  } | null>(null);
  const [decryptedRepos, setDecryptedRepos] = useState<
    Record<string, { pledgedPar: bigint; purchasePrice: bigint; repurchasePrice: bigint }>
  >({});

  // Auditor tab state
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

  // Issuer create offering state
  const [newName, setNewName] = useState("Cedula 13-Week Commercial Paper Note 2027C");
  const [newSymbol, setNewSymbol] = useState("CDL-13W-27C");
  const [newAmountStr, setNewAmountStr] = useState("1000000");
  const [newTermDays, setNewTermDays] = useState("91");
  const [newBaseRateBps, setNewBaseRateBps] = useState("425");
  const [newStepBps, setNewStepBps] = useState("5");
  const [newCloseHours, setNewCloseHours] = useState("720");
  const [newHaircutBps, setNewHaircutBps] = useState("200");
  const [newRepoRateBps, setNewRepoRateBps] = useState("480");
  const [newAuditor, setNewAuditor] = useState<string>(CONTRACTS.smokeDealer);

  useEffect(() => {
    setDecryptedReceipt(null);
    setDecryptedRepos({});
    setAuditResult(null);
    setAuditError(null);
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, [address, chainId, activeOffering?.seriesId]);

  // Auto-switch sensible default tab when series phase changes
  useEffect(() => {
    if (!activeOffering) return;
    if (activeOffering.phase === "Finalized" && (tab === "competitive" || tab === "noncomp")) {
      setTab("clearing");
    } else if (activeOffering.phase === "Open" && tab === "clearing") {
      setTab("competitive");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOffering?.seriesId, activeOffering?.phase]);

  const userRepos = useMemo(
    () =>
      address
        ? repoPositions.filter(
            (p) => p.borrower.toLowerCase() === address.toLowerCase()
          )
        : [],
    [repoPositions, address]
  );

  if (!activeOffering) {
    return (
      <div className="desk-card p-6 text-center text-xs font-mono text-[#475569]">
        Select an offering to open the execution ticket.
      </div>
    );
  }

  const isOpen = activeOffering.phase === "Open";
  const isRevealPending = activeOffering.phase === "RevealPending";
  const isFinalized = activeOffering.phase === "Finalized";
  const tickRateBps =
    activeOffering.baseRateBps + selectedTick * activeOffering.tickStepBps;
  const tickMetrics = computeTickMetrics(tickRateBps, activeOffering.termDays);
  const compParParsed = parseUsdInput(compAmountStr);
  const nonCompParParsed = parseUsdInput(nonCompAmountStr);
  const repoParParsed = parseUsdInput(repoAmountStr);

  const clearingPricePer100 =
    isFinalized && activeOffering.clearingResults.pricePer100 > 0n
      ? activeOffering.clearingResults.pricePer100
      : tickMetrics.pricePer100;

  const repoPreview =
    repoParParsed && repoParParsed > 0n
      ? computeRepoPreview(
          repoParParsed,
          clearingPricePer100,
          activeOffering.repoHaircutBps,
          activeOffering.repoRateBps,
          repoDays
        )
      : null;

  const nowSec = BigInt(Math.floor(Date.now() / 1000));
  const canRequestReveal =
    isOpen && (nowSec >= activeOffering.closeTimestamp || isOwner);

  async function ensurePermit(): Promise<void> {
    if (!hasPermit) {
      setStatusMsg("Awaiting EIP-712 decryption permit signature...");
      await grantPermitMutation.mutateAsync(permitContracts);
      await refetchPermit();
    }
  }

  async function handleSubmitCompetitive() {
    if (!address || !walletClient || !publicClient || !compParParsed || compParParsed <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Encrypting tick #${selectedTick} (euint8) & par ${formatUsd(compParParsed, 2)} (euint64) in 1 proof...`);
      const enc = await encryptMutation.mutateAsync({
        values: [
          { value: BigInt(selectedTick), type: "euint8" },
          { value: compParParsed, type: "euint64" },
        ],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: address,
      });

      setStatusMsg("Submitting submitCompetitiveTender transaction...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "submitCompetitiveTender",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.encryptedValues[1] as Hex,
          enc.inputProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg(`Competitive tender submitted on-chain (sealed at Tick #${selectedTick}).`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Competitive tender failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitNonComp() {
    if (!address || !walletClient || !publicClient || !nonCompParParsed || nonCompParParsed <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Encrypting non-competitive tender ${formatUsd(nonCompParParsed, 2)} (euint64)...`);
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: nonCompParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: address,
      });

      setStatusMsg("Submitting submitNonCompetitiveTender transaction...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "submitNonCompetitiveTender",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Non-competitive tender submitted on-chain.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Non-competitive tender failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestReveal() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg("Step 1/3: Marking 17 aggregate handles publicly decryptable...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "requestClearingReveal",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Reveal requested. Proceed to Step 2 + 3 to fetch KMS proof & finalize.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "requestClearingReveal failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalizeClearing() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      const handles = (await publicClient.readContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "getClearingHandles",
        args: [activeOffering!.seriesId],
      })) as readonly Hex[];

      const publicDec = await withRelayerBackoff(
        "Step 2/3: Fetching KMS public decryption proof (17 handles)",
        () =>
          sdk.decryption.decryptPublicValues(
            [...handles] as `0x${string}`[],
            { proof: true, timeout: 60_000 }
          ),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
      );

      const clearNonComp = lookupClearBigInt(
        publicDec.clearValues as Record<string, unknown>,
        handles[0]
      );
      const clearBuckets = handles
        .slice(1)
        .map((h) =>
          lookupClearBigInt(publicDec.clearValues as Record<string, unknown>, h)
        ) as [
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
      ];

      setStatusMsg("Step 3/3: Verifying KMS signatures on-chain (FHE.checkSignatures)...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "finalizeClearing",
        args: [
          activeOffering!.seriesId,
          clearNonComp,
          clearBuckets,
          publicDec.decryptionProof,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Auction finalized! Official US Treasury Results sheet verified on-chain.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "finalizeClearing failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSettleTender() {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg("Executing uniform settlement (cBOND mint + cUSDC refund)...");
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "settleTender",
        args: [activeOffering!.seriesId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecryptedReceipt(null);
      setStatusMsg("Settlement complete. Click 'Decrypt Settlement Receipt' to reveal your allocation.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "settleTender failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecryptReceipt() {
    if (!seriesState) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await ensurePermit();
      const inputs: Array<{ encryptedValue: `0x${string}`; contractAddress: Address }> = [];
      if (!isZeroHandle(seriesState.wonParHandle)) {
        inputs.push({ encryptedValue: seriesState.wonParHandle, contractAddress: CONTRACTS.cedulaDesk });
      }
      if (!isZeroHandle(seriesState.refundHandle)) {
        inputs.push({ encryptedValue: seriesState.refundHandle, contractAddress: CONTRACTS.cedulaDesk });
      }
      if (inputs.length === 0) {
        setDecryptedReceipt({ wonPar: 0n, refund: 0n });
        setStatusMsg("Settlement receipt is zero.");
        return;
      }
      const clearMap = await withRelayerBackoff(
        "Decrypting settlement receipt",
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 90_000 }
      );
      setDecryptedReceipt({
        wonPar: lookupClearBigInt(clearMap as Record<string, unknown>, seriesState.wonParHandle),
        refund: lookupClearBigInt(clearMap as Record<string, unknown>, seriesState.refundHandle),
      });
      setStatusMsg("Settlement receipt decrypted locally.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to decrypt settlement receipt.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenRepo() {
    if (!address || !walletClient || !publicClient || !repoParParsed || repoParParsed <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Encrypting collateral par ${formatUsd(repoParParsed, 2)} cBOND...`);
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: repoParParsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: address,
      });
      setStatusMsg(`Opening ${repoDays}-day confidential GMRA repo...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "openRepo",
        args: [
          activeOffering!.seriesId,
          enc.encryptedValues[0] as Hex,
          enc.inputProof,
          repoDays,
        ],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Overnight repo opened. Collateral sealed in escrow & cUSD disbursed.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "openRepo failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFundRepoPool() {
    const parsed = parseUsdInput(poolFundStr);
    if (!address || !walletClient || !publicClient || !parsed || parsed <= 0n) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Encrypting ${formatUsd(parsed, 2)} cUSD repo pool deposit...`);
      const enc = await encryptMutation.mutateAsync({
        values: [{ value: parsed, type: "euint64" }],
        contractAddress: CONTRACTS.cedulaDesk,
        userAddress: address,
      });
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "fundRepoPool",
        args: [enc.encryptedValues[0] as Hex, enc.inputProof],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setStatusMsg("Repo liquidity pool funded.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "fundRepoPool failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecryptRepo(pos: RepoPositionView) {
    setErrorMsg(null);
    setBusy(true);
    try {
      await ensurePermit();
      const inputs = [pos.pledgedPar, pos.purchasePrice, pos.repurchasePrice]
        .filter((h) => !isZeroHandle(h))
        .map((encryptedValue) => ({
          encryptedValue,
          contractAddress: CONTRACTS.cedulaDesk,
        }));
      if (inputs.length === 0) {
        setDecryptedRepos((prev) => ({
          ...prev,
          [pos.repoId.toString()]: { pledgedPar: 0n, purchasePrice: 0n, repurchasePrice: 0n },
        }));
        return;
      }
      const clearMap = await withRelayerBackoff(
        `Decrypting Repo #${pos.repoId.toString()}`,
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 90_000 }
      );
      setDecryptedRepos((prev) => ({
        ...prev,
        [pos.repoId.toString()]: {
          pledgedPar: lookupClearBigInt(clearMap as Record<string, unknown>, pos.pledgedPar),
          purchasePrice: lookupClearBigInt(clearMap as Record<string, unknown>, pos.purchasePrice),
          repurchasePrice: lookupClearBigInt(clearMap as Record<string, unknown>, pos.repurchasePrice),
        },
      }));
      setStatusMsg(`Repo #${pos.repoId.toString()} position decrypted.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to decrypt repo position.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRepayRepo(repoId: bigint) {
    if (!walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setBusy(true);
    try {
      setStatusMsg(`Repaying Repo #${repoId.toString()} homomorphically...`);
      const hash = await walletClient.writeContract({
        address: CONTRACTS.cedulaDesk,
        abi: CEDULA_DESK_ABI,
        functionName: "repayRepo",
        args: [repoId],
      });
      await publicClient.waitForTransactionReceipt({ hash });
      setLastTxHash(hash);
      setDecryptedRepos((prev) => {
        const next = { ...prev };
        delete next[repoId.toString()];
        return next;
      });
      setStatusMsg(`Repo #${repoId.toString()} repayment processed. Check cBOND balance.`);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "repayRepo failed.");
    } finally {
      setBusy(false);
    }
  }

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
      await ensurePermit();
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

      const handles = [compH, nonCompH, tickH, escrowH, settlement[0], settlement[1]];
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
      setStatusMsg("Compliance audit record decrypted via selective FHE.allow ACL.");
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
    if (!walletClient || !publicClient || !address) return;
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
        args: [newName.trim(), newSymbol.trim(), "", address, CONTRACTS.cedulaDesk, matTs],
      });
      const bondReceipt = await publicClient.waitForTransactionReceipt({ hash: bondHash });
      if (!bondReceipt.contractAddress) throw new Error("Missing deployed bond address.");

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
      setStatusMsg(`New live offering Series #${newNextId.toString()} (${newSymbol}) created.`);
      onRefresh();
      onSelectSeries(newNextId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create offering.");
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ id: TicketTab; label: string }> = [
    { id: "competitive", label: "Competitive" },
    { id: "noncomp", label: "Non-Comp" },
    { id: "clearing", label: "Clear & Settle" },
    { id: "repo", label: "Overnight Repo" },
    { id: "auditor", label: "Auditor / Issuer" },
  ];

  return (
    <div className="desk-card overflow-hidden">
      {/* Segmented Tabs */}
      <div className="grid grid-cols-5 border-b border-[#E2E4E9] bg-[#FAF9F6]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setErrorMsg(null);
            }}
            className={`py-2.5 px-1 text-[10px] sm:text-[11px] font-medium border-r last:border-r-0 border-[#E2E4E9] transition-colors truncate ${
              tab === t.id
                ? "bg-white text-[#0F172A] border-b-2 border-b-[#0F172A]"
                : "text-[#475569] hover:text-[#0F172A]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-5 space-y-4">
        {/* TAB 1: COMPETITIVE */}
        {tab === "competitive" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Competitive Sealed Tender
                </h3>
                <p className="text-[11px] text-[#475569] mt-0.5">
                  Double-encrypted in 1 ZK proof (`euint8` tick + `euint64` par).
                </p>
              </div>
              <span className="badge-sealed">
                <Lock className="w-2.5 h-2.5" />
                35% Cap
              </span>
            </div>

            {!isOpen && (
              <div className="p-3 border border-[#FDE68A] bg-[#FFFBEB] text-[11px] text-[#92400E]">
                This offering is currently <strong>{activeOffering.phase}</strong>. Switch to an{" "}
                <strong>Open</strong> series (e.g. Series #2) to submit bids.
              </div>
            )}

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569] mb-1">
                Discount Rate Tick (Click Ladder or Select)
              </label>
              <select
                value={selectedTick}
                onChange={(e) => onSelectTick(Number(e.target.value))}
                disabled={!isOpen}
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2 font-num text-xs text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              >
                {Array.from({ length: NUM_TICKS }, (_, tick) => {
                  const r = activeOffering.baseRateBps + tick * activeOffering.tickStepBps;
                  const m = computeTickMetrics(r, activeOffering.termDays);
                  return (
                    <option key={tick} value={tick}>
                      Tick {String(tick).padStart(2, "0")} · {formatBpsPct(r, 3)} (Price{" "}
                      {formatPricePer100(m.pricePer100)} · Inv {formatBpsPct(m.investmentRateMilliPct / 10n, 3)})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                  Par Amount (cUSDC Escrow)
                </label>
                <span className="font-num text-[10px] text-[#475569]">
                  Cap: {formatUsd(activeOffering.maxCompetitiveAward, 0)}
                </span>
              </div>
              <input
                type="text"
                value={compAmountStr}
                onChange={(e) => setCompAmountStr(e.target.value)}
                disabled={!isOpen}
                placeholder="100000"
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2 font-num text-sm text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              />
              <div className="grid grid-cols-4 gap-1.5 mt-2">
                {[
                  { label: "$50k", val: "50000" },
                  { label: "$100k", val: "100000" },
                  { label: "$250k", val: "250000" },
                  {
                    label: "35% Cap",
                    val: (activeOffering.maxCompetitiveAward / USD_UNIT).toString(),
                  },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setCompAmountStr(chip.val)}
                    disabled={!isOpen}
                    className="border border-[#E2E4E9] bg-[#FAF9F6] py-1 text-[10px] font-mono text-[#0F172A] hover:border-[#0F172A] disabled:opacity-40"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[#E2E4E9] bg-[#FAF9F6] p-3 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[#475569]">Est. Cash at Selected Tick</span>
                <span className="font-num font-semibold text-[#0F172A]">
                  {compParParsed
                    ? formatUsd(computeEstimatedCashCost(compParParsed, tickMetrics.pricePer100), 2)
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">Max Par Escrowed (1:1)</span>
                <span className="font-num text-[#0F172A]">
                  {compParParsed ? formatUsd(compParParsed, 2) : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#475569]">Implied Discount Refund</span>
                <span className="font-num text-[#065F46]">
                  {compParParsed
                    ? formatUsd(
                        compParParsed -
                          computeEstimatedCashCost(compParParsed, tickMetrics.pricePer100),
                        2
                      )
                    : "—"}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-[#475569] leading-relaxed">
              Excess above the 35% statutory award limit (31 CFR § 356.22) is silently capped
              homomorphically via <code className="font-mono text-[10px]">FHE.min</code> and
              refunded immediately in <code className="font-mono text-[10px]">cUSDC</code>.
            </p>

            <button
              type="button"
              onClick={handleSubmitCompetitive}
              disabled={!onBscTestnet || !isOpen || busy || !compParParsed || compParParsed <= 0n}
              className="w-full bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-3.5 h-3.5" />
              {busy ? "Encrypting & Submitting..." : "Encrypt (euint8 + euint64) & Submit Tender"}
            </button>
          </div>
        )}

        {/* TAB 2: NON-COMPETITIVE */}
        {tab === "noncomp" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Non-Competitive Tender
              </h3>
              <p className="text-[11px] text-[#475569] mt-0.5">
                Filled first under 31 CFR § 356.20(a)(1) at the exact uniform clearing rate.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                  Par Amount (cUSDC Escrow)
                </label>
                <span className="font-num text-[10px] text-[#475569]">
                  Max: {formatUsd(activeOffering.nonCompCapPerUser, 0)}
                </span>
              </div>
              <input
                type="text"
                value={nonCompAmountStr}
                onChange={(e) => setNonCompAmountStr(e.target.value)}
                disabled={!isOpen}
                placeholder="50000"
                className="w-full border border-[#CBD5E1] bg-white px-3 py-2 font-num text-sm text-[#0F172A] focus:outline-none focus:border-[#0F172A]"
              />
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {["25000", "50000", "100000"].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setNonCompAmountStr(v)}
                    disabled={!isOpen}
                    className="border border-[#E2E4E9] bg-[#FAF9F6] py-1 text-[10px] font-mono text-[#0F172A] hover:border-[#0F172A] disabled:opacity-40"
                  >
                    ${Number(v) / 1000}k
                  </button>
                ))}
              </div>
            </div>

            <div className="border border-[#E2E4E9] bg-[#FAF9F6] p-3 text-[11px] text-[#475569] leading-relaxed">
              Non-competitive tenders encrypt only par size (<code className="font-mono text-[10px]">euint64</code>)
              and receive priority allocation at the single stop-out discount rate determined
              by competitive dealers. Any amount above{" "}
              <span className="font-num text-[#0F172A]">
                {formatUsd(activeOffering.nonCompCapPerUser, 0)}
              </span>{" "}
              is refunded instantly.
            </div>

            <button
              type="button"
              onClick={handleSubmitNonComp}
              disabled={!onBscTestnet || !isOpen || busy || !nonCompParParsed || nonCompParParsed <= 0n}
              className="w-full bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 transition-colors inline-flex items-center justify-center gap-2"
            >
              <Lock className="w-3.5 h-3.5" />
              {busy ? "Encrypting & Submitting..." : "Encrypt (euint64) & Submit Non-Comp"}
            </button>
          </div>
        )}

        {/* TAB 3: CLEARING & SETTLEMENT */}
        {tab === "clearing" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                3-Step KMS Clearing &amp; Uniform Settlement
              </h3>
              <p className="text-[11px] text-[#475569] mt-0.5">
                Self-relaying public reveal of 17 aggregate handles only. Individual bids stay sealed forever.
              </p>
            </div>

            <div className="border border-[#E2E4E9] divide-y divide-[#E2E4E9]">
              <div className="p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#475569]">
                    Step 1 · Mark Aggregates Decryptable
                  </div>
                  <div className="text-xs text-[#0F172A] mt-0.5">
                    {isOpen
                      ? canRequestReveal
                        ? "Ready to close & request reveal"
                        : `Closes ${formatUtcDate(activeOffering.closeTimestamp)}`
                      : "Completed (17 handles marked)"}
                  </div>
                </div>
                {isOpen ? (
                  <button
                    type="button"
                    onClick={handleRequestReveal}
                    disabled={!onBscTestnet || !canRequestReveal || busy}
                    className="text-[11px] font-medium bg-[#0F172A] text-white px-3 py-1.5 hover:bg-[#1E293B] disabled:opacity-40 shrink-0"
                  >
                    Request Reveal
                  </button>
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                )}
              </div>

              <div className="p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-[10px] uppercase text-[#475569]">
                    Step 2 + 3 · KMS Proof &amp; Finalize
                  </div>
                  <div className="text-xs text-[#0F172A] mt-0.5">
                    {isFinalized
                      ? "Verified via FHE.checkSignatures"
                      : isRevealPending
                      ? "Awaiting Relayer proof + on-chain finalize"
                      : "Pending Step 1"}
                  </div>
                </div>
                {isFinalized ? (
                  <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                ) : (
                  <button
                    type="button"
                    onClick={handleFinalizeClearing}
                    disabled={!onBscTestnet || !isRevealPending || busy}
                    className="text-[11px] font-medium bg-[#065F46] text-white px-3 py-1.5 hover:bg-[#047857] disabled:opacity-40 shrink-0"
                  >
                    Fetch &amp; Finalize
                  </button>
                )}
              </div>
            </div>

            <div className="border border-[#E2E4E9] bg-[#FAF9F6] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#0F172A]">
                  Your Uniform Settlement Receipt
                </span>
                <span
                  className={
                    seriesState?.settled
                      ? "badge-verified"
                      : seriesState?.hasParticipated
                      ? "badge-sealed"
                      : "badge-neutral"
                  }
                >
                  {seriesState?.settled
                    ? "Settled"
                    : seriesState?.hasParticipated
                    ? "Ready to Settle"
                    : "No Bid"}
                </span>
              </div>

              {!seriesState?.settled ? (
                <button
                  type="button"
                  onClick={handleSettleTender}
                  disabled={!onBscTestnet || !isFinalized || !seriesState?.hasParticipated || busy}
                  className="w-full bg-[#0F172A] text-white py-2 px-3 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                >
                  Settle Tender (Uniform cBOND + cUSDC Call Graph)
                </button>
              ) : (
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Allocation ({activeOffering.symbol})</span>
                    <span className="font-num font-semibold text-[#0F172A]">
                      {decryptedReceipt
                        ? `${formatUsd(decryptedReceipt.wonPar, 6)} cBOND`
                        : formatHandle(seriesState.wonParHandle)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Discount / Losing Refund</span>
                    <span className="font-num font-semibold text-[#065F46]">
                      {decryptedReceipt
                        ? `${formatUsd(decryptedReceipt.refund, 6)} cUSDC`
                        : formatHandle(seriesState.refundHandle)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDecryptReceipt}
                    disabled={!onBscTestnet || busy}
                    className="w-full mt-1 border border-[#065F46] bg-white text-[#065F46] py-1.5 text-[11px] font-medium hover:bg-[#ECFDF5] inline-flex items-center justify-center gap-1.5"
                  >
                    <Unlock className="w-3 h-3" />
                    {hasPermit ? "Decrypt Settlement Receipt" : "Sign Permit & Decrypt Receipt"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: OVERNIGHT REPO */}
        {tab === "repo" && (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Confidential GMRA Repo Facility
                </h3>
                <p className="text-[11px] text-[#475569] mt-0.5">
                  Pledge settled cBOND for overnight cUSDC cash without leaking position size.
                </p>
              </div>
              <span className="badge-neutral">
                {formatBpsPct(activeOffering.repoHaircutBps, 2)} HC
              </span>
            </div>

            {!isFinalized && (
              <div className="p-3 border border-[#FDE68A] bg-[#FFFBEB] text-[11px] text-[#92400E]">
                Repo opens after auction clearing finalizes. Select <strong>Series #1 (Finalized)</strong> to borrow against settled notes.
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-[10px] font-mono uppercase text-[#475569] mb-1">
                  Collateral Par ({activeOffering.symbol})
                </label>
                <input
                  type="text"
                  value={repoAmountStr}
                  onChange={(e) => setRepoAmountStr(e.target.value)}
                  disabled={!isFinalized}
                  className="w-full border border-[#CBD5E1] bg-white px-3 py-2 font-num text-sm text-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[#475569] mb-1">
                  Term (Days)
                </label>
                <select
                  value={repoDays}
                  onChange={(e) => setRepoDays(Number(e.target.value))}
                  disabled={!isFinalized}
                  className="w-full border border-[#CBD5E1] bg-white px-2.5 py-2 font-num text-sm text-[#0F172A]"
                >
                  {[1, 7, 14, 30].map((d) => (
                    <option key={d} value={d}>
                      {d}d
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {repoPreview && (
              <div className="border border-[#E2E4E9] bg-[#FAF9F6] p-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#475569]">Collateral Market Value</span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(repoPreview.marketValue, 2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">
                    Purchase Price (post {formatBpsPct(activeOffering.repoHaircutBps, 2)} HC)
                  </span>
                  <span className="font-num font-semibold text-[#065F46]">
                    {formatUsd(repoPreview.purchasePrice, 6)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">
                    Interest ({formatBpsPct(activeOffering.repoRateBps, 2)} Act/360 · {repoDays}d)
                  </span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(repoPreview.repoInterest, 6)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#E2E4E9] pt-1.5 font-semibold">
                  <span className="text-[#0F172A]">Repurchase Price</span>
                  <span className="font-num text-[#0F172A]">
                    {formatUsd(repoPreview.repurchasePrice, 6)}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleOpenRepo}
              disabled={!onBscTestnet || !isFinalized || busy || !repoParParsed || repoParParsed <= 0n}
              className="w-full bg-[#0F172A] text-white py-2.5 px-4 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40 inline-flex items-center justify-center gap-2"
            >
              <Landmark className="w-3.5 h-3.5" />
              {busy ? "Processing..." : "Encrypt & Open Repo Position"}
            </button>

            <div className="pt-2 border-t border-[#E2E4E9]">
              <button
                type="button"
                onClick={() => setShowFundPool((s) => !s)}
                className="text-[11px] font-mono text-[#475569] hover:text-[#0F172A] underline"
              >
                {showFundPool ? "Hide Repo Pool Funding" : "+ Fund Repo Liquidity Pool (cUSDC)"}
              </button>
              {showFundPool && (
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={poolFundStr}
                    onChange={(e) => setPoolFundStr(e.target.value)}
                    className="flex-1 border border-[#CBD5E1] px-2.5 py-1.5 font-num text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleFundRepoPool}
                    disabled={!onBscTestnet || busy}
                    className="border border-[#0F172A] px-3 py-1.5 text-[11px] font-medium hover:bg-[#0F172A] hover:text-white disabled:opacity-40"
                  >
                    Fund Pool
                  </button>
                </div>
              )}
            </div>

            {/* User Repo Positions */}
            <div className="pt-3 border-t border-[#E2E4E9] space-y-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                Your Repo Positions ({userRepos.length})
              </div>
              {userRepos.length === 0 ? (
                <p className="text-[11px] text-[#475569]">
                  {isConnected ? "No repo positions for connected wallet." : "Connect wallet to view repo positions."}
                </p>
              ) : (
                userRepos.map((pos) => {
                  const dec = decryptedRepos[pos.repoId.toString()];
                  return (
                    <div
                      key={pos.repoId.toString()}
                      className="border border-[#E2E4E9] bg-[#FAF9F6] p-3 text-[11px] space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#0F172A]">
                          Repo #{pos.repoId.toString()} · Series #{pos.seriesId.toString()} ({pos.repoDays}d)
                        </span>
                        <span className={pos.active ? "badge-verified" : "badge-neutral"}>
                          {pos.active ? "Active" : "Closed"}
                        </span>
                      </div>
                      <div className="font-num text-[#475569] space-y-0.5">
                        <div>
                          Collateral:{" "}
                          <span className="text-[#0F172A]">
                            {dec ? `${formatUsd(dec.pledgedPar, 6)} cBOND` : formatHandle(pos.pledgedPar)}
                          </span>
                        </div>
                        <div>
                          Purchase:{" "}
                          <span className="text-[#0F172A]">
                            {dec ? `${formatUsd(dec.purchasePrice, 6)} cUSDC` : formatHandle(pos.purchasePrice)}
                          </span>
                        </div>
                        <div>
                          Repurchase:{" "}
                          <span className="text-[#0F172A]">
                            {dec ? `${formatUsd(dec.repurchasePrice, 6)} cUSDC` : formatHandle(pos.repurchasePrice)}
                          </span>
                        </div>
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDecryptRepo(pos)}
                          disabled={!onBscTestnet || busy}
                          className="flex-1 border border-[#CBD5E1] bg-white py-1 text-[10px] font-medium hover:border-[#0F172A]"
                        >
                          {hasPermit ? "Decrypt" : "Permit & Decrypt"}
                        </button>
                        {pos.active && (
                          <button
                            type="button"
                            onClick={() => handleRepayRepo(pos.repoId)}
                            disabled={!onBscTestnet || busy}
                            className="flex-1 bg-[#0F172A] text-white py-1 text-[10px] font-medium hover:bg-[#1E293B] disabled:opacity-40"
                          >
                            Repay Repo
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 5: COMPLIANCE AUDITOR & ISSUER DESK */}
        {tab === "auditor" && (
          <div className="space-y-5">
            {/* Selective Disclosure Auditor View */}
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5" />
                    Compliance Auditor View
                  </h3>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    Selective <code className="font-mono text-[10px]">FHE.allow(..., auditor)</code> disclosure
                    for verifying 35% cap compliance without exposing bids publicly.
                  </p>
                </div>
              </div>

              <div className="text-[11px] font-mono bg-[#FAF9F6] border border-[#E2E4E9] px-3 py-2 flex items-center justify-between">
                <span className="text-[#475569]">Designated Auditor:</span>
                <span className="text-[#0F172A]">{formatAddress(activeOffering.auditor)}</span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-mono uppercase text-[#475569]">
                    Target Dealer Address
                  </label>
                  <button
                    type="button"
                    onClick={() => setAuditTarget(CONTRACTS.smokeDealer)}
                    className="text-[10px] font-mono text-[#065F46] underline"
                  >
                    Use Live Smoke Dealer
                  </button>
                </div>
                <input
                  type="text"
                  value={auditTarget}
                  onChange={(e) => setAuditTarget(e.target.value)}
                  className="w-full border border-[#CBD5E1] bg-white px-2.5 py-2 font-num text-[11px]"
                />
              </div>

              <button
                type="button"
                onClick={handleAuditorDecrypt}
                disabled={!onBscTestnet || busy}
                className="w-full bg-[#065F46] text-white py-2 px-3 text-xs font-medium hover:bg-[#047857] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Decrypt Dealer Compliance Record
              </button>

              {auditError && (
                <div className="p-2.5 border border-[#FECACA] bg-[#FEF2F2] text-[11px] text-[#991B1B] leading-relaxed">
                  {auditError}
                </div>
              )}

              {auditResult && (
                <div className="border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#A7F3D0]">
                    <span className="font-mono font-semibold text-[#065F46]">
                      Audit: {formatAddress(auditResult.target)}
                    </span>
                    <span className="badge-verified">
                      {auditResult.compTotal <= activeOffering.maxCompetitiveAward
                        ? "35% Cap Compliant"
                        : "Exceeded"}
                    </span>
                  </div>
                  <div className="flex justify-between font-num">
                    <span className="text-[#475569]">Comp Total (% of Offering)</span>
                    <span className="text-[#0F172A] font-semibold">
                      {formatUsd(auditResult.compTotal, 2)} (
                      {activeOffering.offeringAmount > 0n
                        ? ((Number(auditResult.compTotal) * 100) / Number(activeOffering.offeringAmount)).toFixed(2)
                        : "0.00"}
                      %)
                    </span>
                  </div>
                  <div className="flex justify-between font-num">
                    <span className="text-[#475569]">Non-Comp Bid</span>
                    <span className="text-[#0F172A]">{formatUsd(auditResult.nonCompBid, 2)}</span>
                  </div>
                  <div className="flex justify-between font-num">
                    <span className="text-[#475569]">Last Bid Tick</span>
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
                  <div className="flex justify-between font-num">
                    <span className="text-[#475569]">Settled cBOND / Refund</span>
                    <span className="text-[#0F172A]">
                      {formatUsd(auditResult.wonPar, 2)} / {formatUsd(auditResult.refund, 2)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Issuer Desk (owner()-gated) */}
            <div className="pt-4 border-t border-[#E2E4E9] space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                  <PlusCircle className="w-3.5 h-3.5" />
                  Issuer Desk
                </h3>
                <span className={isOwner ? "badge-verified" : "badge-neutral"}>
                  {isOwner ? "Owner Connected" : "Owner Only"}
                </span>
              </div>

              {!isOwner ? (
                <p className="text-[11px] text-[#475569]">
                  Connected wallet is not <code className="font-mono text-[10px]">CedulaDesk.owner()</code> (
                  <span className="font-num">{formatAddress(deskOwner)}</span>). Connect the issuer key to deploy new offering series.
                </p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Series Name"
                      className="col-span-2 border border-[#CBD5E1] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={newSymbol}
                      onChange={(e) => setNewSymbol(e.target.value)}
                      placeholder="Symbol"
                      className="border border-[#CBD5E1] px-2.5 py-1.5 font-mono text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Offering ($)</label>
                      <input type="text" value={newAmountStr} onChange={(e) => setNewAmountStr(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Term Days</label>
                      <input type="text" value={newTermDays} onChange={(e) => setNewTermDays(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Close (hrs)</label>
                      <input type="text" value={newCloseHours} onChange={(e) => setNewCloseHours(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Base bps</label>
                      <input type="text" value={newBaseRateBps} onChange={(e) => setNewBaseRateBps(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Step bps</label>
                      <input type="text" value={newStepBps} onChange={(e) => setNewStepBps(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">HC bps</label>
                      <input type="text" value={newHaircutBps} onChange={(e) => setNewHaircutBps(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                    <div>
                      <label className="block text-[9px] font-mono uppercase text-[#475569]">Repo bps</label>
                      <input type="text" value={newRepoRateBps} onChange={(e) => setNewRepoRateBps(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-xs" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[9px] font-mono uppercase text-[#475569]">Auditor Address</label>
                    <input type="text" value={newAuditor} onChange={(e) => setNewAuditor(e.target.value)} className="w-full border border-[#CBD5E1] px-2 py-1 font-num text-[11px]" />
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateOffering}
                    disabled={!onBscTestnet || busy}
                    className="w-full bg-[#0F172A] text-white py-2 text-xs font-medium hover:bg-[#1E293B] disabled:opacity-40"
                  >
                    Deploy Bond &amp; Create New Offering
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Shared Action Feedback Bar */}
        {(statusMsg || errorMsg) && (
          <div
            className={`p-3 border text-[11px] font-mono space-y-1 ${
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
  );
}
