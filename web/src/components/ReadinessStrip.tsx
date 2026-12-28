import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Coins,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  Unlock,
} from "lucide-react";
import {
  useGrantPermit,
  useHasPermit,
  useRevokePermits,
  useZamaSDK,
} from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import { useAccount, useChainId, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import type { OfferingView, UserSeriesState } from "../hooks/useDeskData.ts";
import { ERC20_MOCK_ABI, ERC7984_ABI } from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanTx,
  CONTRACTS,
  OFFICIAL_USDC_MINT_MAX,
} from "../lib/contracts.ts";
import {
  formatHandle,
  formatUsd,
  isZeroHandle,
  lookupClearBigInt,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

interface ReadinessStripProps {
  activeOffering?: OfferingView;
  usdcMockBalance?: bigint;
  cUsdBalanceHandle?: Hex;
  isSettlementOperator?: boolean;
  seriesState?: UserSeriesState | null;
  onRefresh: () => void;
  onPermitChange?: (granted: boolean) => void;
}

export function ReadinessStrip({
  activeOffering,
  usdcMockBalance = 0n,
  cUsdBalanceHandle,
  isSettlementOperator = false,
  seriesState,
  onRefresh,
  onPermitChange,
}: ReadinessStripProps) {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
  const sdk = useZamaSDK();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const bondAddress = activeOffering?.bondToken;

  // Scoped permit contracts (zama-typescript rule: scope permits narrowly!)
  const permitContracts = useMemo<Address[]>(() => {
    const list: Address[] = [CONTRACTS.cedulaDesk, CONTRACTS.officialCUSDCMock];
    if (bondAddress) list.push(bondAddress);
    return list;
  }, [bondAddress]);

  const { data: hasPermit = false, refetch: refetchPermit } = useHasPermit(
    { contractAddresses: permitContracts },
    { enabled: Boolean(isConnected && onBscTestnet && address) }
  );
  const grantPermitMutation = useGrantPermit();
  const revokePermitsMutation = useRevokePermits();

  const [fundingBusy, setFundingBusy] = useState(false);
  const [opBusy, setOpBusy] = useState(false);
  const [decryptBusy, setDecryptBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);

  // Private decrypted balances (reset whenever account, chain, or handles change)
  const [decryptedBalances, setDecryptedBalances] = useState<{
    cUsd: bigint | null;
    bond: bigint | null;
  }>({ cUsd: null, bond: null });

  useEffect(() => {
    setDecryptedBalances({ cUsd: null, bond: null });
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, [address, chainId, activeOffering?.seriesId]);

  useEffect(() => {
    onPermitChange?.(Boolean(hasPermit));
  }, [hasPermit, onPermitChange]);

  const bondOpReady = Boolean(seriesState?.isBondOperator);
  const allOperatorsReady = isSettlementOperator && (!bondAddress || bondOpReady);

  async function handleJudgeFunding() {
    if (!address || !walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setFundingBusy(true);
    try {
      setStatusMsg("Step 1/2: Minting $1,000,000 USDCMock...");
      const mintHash = await walletClient.writeContract({
        address: CONTRACTS.officialUSDCMock,
        abi: ERC20_MOCK_ABI,
        functionName: "mint",
        args: [address, OFFICIAL_USDC_MINT_MAX],
      });
      await publicClient.waitForTransactionReceipt({ hash: mintHash });
      setLastTxHash(mintHash);

      setStatusMsg("Step 2/2: Approving & shielding $1,000,000 into official cUSDCMock...");
      const wrapped = sdk.createWrappedToken(CONTRACTS.officialCUSDCMock);
      const shieldResult = await wrapped.shield(OFFICIAL_USDC_MINT_MAX, {
        approvalStrategy: "exact",
      });
      setLastTxHash(shieldResult.txHash);
      setStatusMsg("Funded $1,000,000 official cUSDCMock successfully.");
      setDecryptedBalances((prev) => ({ ...prev, cUsd: null }));
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Funding transaction failed.");
    } finally {
      setFundingBusy(false);
    }
  }

  async function handleAuthorizeOperators() {
    if (!address || !walletClient || !publicClient) return;
    setErrorMsg(null);
    setLastTxHash(null);
    setOpBusy(true);
    try {
      const block = await publicClient.getBlock();
      const until = Number(BigInt(block.timestamp) + 365n * 86_400n);

      if (!isSettlementOperator) {
        setStatusMsg("Authorizing CedulaDesk on cUSDCMock (ERC-7984 setOperator)...");
        const h1 = await walletClient.writeContract({
          address: CONTRACTS.officialCUSDCMock,
          abi: ERC7984_ABI,
          functionName: "setOperator",
          args: [CONTRACTS.cedulaDesk, until],
        });
        await publicClient.waitForTransactionReceipt({ hash: h1 });
        setLastTxHash(h1);
      }

      if (bondAddress && !bondOpReady) {
        setStatusMsg(`Authorizing CedulaDesk on ${activeOffering?.symbol ?? "cBOND"}...`);
        const h2 = await walletClient.writeContract({
          address: bondAddress,
          abi: ERC7984_ABI,
          functionName: "setOperator",
          args: [CONTRACTS.cedulaDesk, until],
        });
        await publicClient.waitForTransactionReceipt({ hash: h2 });
        setLastTxHash(h2);
      }

      setStatusMsg("Desk operator authorization confirmed for settlement & bond token.");
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Operator authorization failed.");
    } finally {
      setOpBusy(false);
    }
  }

  // DecryptGate: EIP-712 permit signing happens ONLY on this explicit click.
  async function handleDecryptPortfolio() {
    if (!address || !onBscTestnet) return;
    setErrorMsg(null);
    setDecryptBusy(true);
    try {
      if (!hasPermit) {
        setStatusMsg("Awaiting EIP-712 decryption permit signature in wallet...");
        await grantPermitMutation.mutateAsync(permitContracts);
        await refetchPermit();
      }

      const inputs: Array<{ encryptedValue: `0x${string}`; contractAddress: Address }> = [];
      if (cUsdBalanceHandle && !isZeroHandle(cUsdBalanceHandle)) {
        inputs.push({
          encryptedValue: cUsdBalanceHandle,
          contractAddress: CONTRACTS.officialCUSDCMock,
        });
      }
      if (
        bondAddress &&
        seriesState?.bondBalanceHandle &&
        !isZeroHandle(seriesState.bondBalanceHandle)
      ) {
        inputs.push({
          encryptedValue: seriesState.bondBalanceHandle,
          contractAddress: bondAddress,
        });
      }

      if (inputs.length === 0) {
        setDecryptedBalances({ cUsd: 0n, bond: 0n });
        setStatusMsg("Permit active. Current encrypted balances are zero.");
        return;
      }

      const clearMap = await withRelayerBackoff(
        "Decrypting portfolio balances",
        () => sdk.decryption.decryptValues(inputs, { timeout: 60_000 }),
        (msg) => setStatusMsg(msg),
        { initialDelayMs: 0, intervalMs: 5_000, maxWaitMs: 90_000 }
      );

      setDecryptedBalances({
        cUsd: lookupClearBigInt(clearMap as Record<string, unknown>, cUsdBalanceHandle ?? ""),
        bond: lookupClearBigInt(
          clearMap as Record<string, unknown>,
          seriesState?.bondBalanceHandle ?? ""
        ),
      });
      setStatusMsg("Portfolio decrypted locally via EIP-712 permit.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Decryption failed.");
    } finally {
      setDecryptBusy(false);
    }
  }

  async function handleRevokePermit() {
    setErrorMsg(null);
    try {
      await revokePermitsMutation.mutateAsync(permitContracts);
      setDecryptedBalances({ cUsd: null, bond: null });
      await refetchPermit();
      setStatusMsg("Decryption permits revoked and local plaintext cleared.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to revoke permits.");
    }
  }

  return (
    <section className="bg-[#FFFFFF] border-b border-[#E2E4E9]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Step 1: Network */}
          <div className="border border-[#E2E4E9] bg-[#FAF9F6] px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                Step 1 · Network
              </div>
              <div className="text-xs font-medium text-[#0F172A] mt-0.5 truncate">
                {!isConnected
                  ? "Wallet Disconnected"
                  : onBscTestnet
                  ? "BSC Testnet (Chain 97)"
                  : `Wrong Network (${chainId})`}
              </div>
            </div>
            {onBscTestnet ? (
              <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
            ) : isConnected ? (
              <button
                type="button"
                onClick={() => switchChain({ chainId: BSC_TESTNET_CHAIN_ID })}
                disabled={isSwitching}
                className="text-[11px] font-medium bg-[#0F172A] text-white px-2.5 py-1 hover:bg-[#1E293B] disabled:opacity-50 shrink-0"
              >
                {isSwitching ? "Switching..." : "Switch 97"}
              </button>
            ) : (
              <span className="badge-neutral">Pending</span>
            )}
          </div>

          {/* Step 2: 1-Click Judge Funding */}
          <div className="border border-[#E2E4E9] bg-[#FAF9F6] px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                Step 2 · Judge Faucet
              </div>
              <div className="font-num text-[11px] text-[#0F172A] mt-0.5 truncate">
                {!isConnected
                  ? "Mint + Shield $1M cUSDC"
                  : decryptedBalances.cUsd !== null
                  ? `${formatUsd(decryptedBalances.cUsd, 2)} cUSDC`
                  : `USDC ${formatUsd(usdcMockBalance, 0)} · ${formatHandle(cUsdBalanceHandle)}`}
              </div>
            </div>
            <button
              type="button"
              onClick={handleJudgeFunding}
              disabled={!onBscTestnet || fundingBusy}
              className="inline-flex items-center gap-1 text-[11px] font-medium border border-[#0F172A] bg-white text-[#0F172A] px-2.5 py-1 hover:bg-[#0F172A] hover:text-white disabled:opacity-40 transition-colors shrink-0"
            >
              <Coins className="w-3 h-3" />
              {fundingBusy ? "Minting..." : "Mint $1M"}
            </button>
          </div>

          {/* Step 3: ERC-7984 Operator Setup */}
          <div className="border border-[#E2E4E9] bg-[#FAF9F6] px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                Step 3 · ERC-7984 Operator
              </div>
              <div className="text-[11px] font-mono text-[#0F172A] mt-0.5 truncate">
                {!isConnected
                  ? "cUSDC + cBOND setOperator"
                  : allOperatorsReady
                  ? "Authorized (Desk Active)"
                  : `cUSDC:${isSettlementOperator ? "OK" : "NO"} · ${activeOffering?.symbol ?? "BOND"}:${bondOpReady ? "OK" : "NO"}`}
              </div>
            </div>
            {allOperatorsReady ? (
              <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
            ) : (
              <button
                type="button"
                onClick={handleAuthorizeOperators}
                disabled={!onBscTestnet || opBusy}
                className="inline-flex items-center gap-1 text-[11px] font-medium border border-[#0F172A] bg-white text-[#0F172A] px-2.5 py-1 hover:bg-[#0F172A] hover:text-white disabled:opacity-40 transition-colors shrink-0"
              >
                <KeyRound className="w-3 h-3" />
                {opBusy ? "Signing..." : "Authorize"}
              </button>
            )}
          </div>

          {/* Step 4: Explicit DecryptGate (Zero unsolicited wallet popups!) */}
          <div className="border border-[#E2E4E9] bg-[#FAF9F6] px-3 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-[0.06em] text-[#475569]">
                Step 4 · DecryptGate
              </div>
              <div className="font-num text-[11px] text-[#0F172A] mt-0.5 truncate">
                {!isConnected
                  ? "EIP-712 Permit Required"
                  : decryptedBalances.bond !== null
                  ? `${activeOffering?.symbol ?? "cBOND"}: ${formatUsd(decryptedBalances.bond, 2)}`
                  : hasPermit
                  ? "Permit Ready · Click Decrypt"
                  : "Sealed · No Auto-Prompt"}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleDecryptPortfolio}
                disabled={!onBscTestnet || decryptBusy}
                className="inline-flex items-center gap-1 text-[11px] font-medium bg-[#065F46] text-white px-2.5 py-1 hover:bg-[#047857] disabled:opacity-40 transition-colors"
              >
                {hasPermit ? (
                  <Unlock className="w-3 h-3" />
                ) : (
                  <Lock className="w-3 h-3" />
                )}
                {decryptBusy
                  ? "Decrypting..."
                  : hasPermit
                  ? "Decrypt"
                  : "Sign Permit"}
              </button>
              {hasPermit && (
                <button
                  type="button"
                  onClick={handleRevokePermit}
                  title="Revoke EIP-712 decryption permit"
                  className="p-1 border border-[#CBD5E1] bg-white text-[#475569] hover:text-[#991B1B] hover:border-[#FECACA]"
                >
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        </div>

        {(statusMsg || errorMsg) && (
          <div
            className={`mt-2.5 px-3 py-1.5 text-[11px] font-mono flex items-center justify-between gap-3 border ${
              errorMsg
                ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
                : "bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]"
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              {errorMsg ? <ShieldAlert className="w-3.5 h-3.5 shrink-0" /> : null}
              {errorMsg || statusMsg}
            </span>
            {lastTxHash && (
              <a
                href={bscScanTx(lastTxHash)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline shrink-0"
              >
                BscScan Tx
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
