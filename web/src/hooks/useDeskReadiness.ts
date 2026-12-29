import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useGrantPermit,
  useHasPermit,
  useRevokePermits,
  useZamaSDK,
} from "@zama-fhe/react-sdk";
import type { Address, Hex } from "viem";
import {
  useAccount,
  useChainId,
  useConnect,
  usePublicClient,
  useSwitchChain,
  useWalletClient,
} from "wagmi";
import type { OfferingView, UserSeriesState } from "./useDeskData.ts";
import { ERC20_MOCK_ABI, ERC7984_ABI } from "../lib/abis.ts";
import {
  BSC_TESTNET_CHAIN_ID,
  CONTRACTS,
  OFFICIAL_USDC_MINT_MAX,
} from "../lib/contracts.ts";
import {
  isZeroHandle,
  lookupClearBigInt,
  withRelayerBackoff,
} from "../lib/treasuryMath.ts";

export interface DeskReadinessController {
  isConnected: boolean;
  address?: Address;
  chainId: number;
  onBscTestnet: boolean;
  isConnecting: boolean;
  isSwitching: boolean;
  usdcMockBalance: bigint;
  cUsdBalanceHandle?: Hex;
  isSettlementOperator: boolean;
  isBondOperator: boolean;
  allOperatorsReady: boolean;
  hasPermit: boolean;
  decryptedBalances: {
    cUsd: bigint | null;
    bond: bigint | null;
  };
  fundingBusy: boolean;
  opBusy: boolean;
  decryptBusy: boolean;
  statusMsg: string | null;
  errorMsg: string | null;
  lastTxHash: string | null;
  completedSteps: number;
  connectWallet: () => void;
  switchToBscTestnet: () => void;
  handleJudgeFunding: () => Promise<void>;
  handleAuthorizeOperators: () => Promise<void>;
  handleDecryptPortfolio: () => Promise<void>;
  handleRevokePermit: () => Promise<void>;
  ensurePermit: (onStatus?: (msg: string) => void) => Promise<void>;
  clearFeedback: () => void;
}

interface UseDeskReadinessParams {
  activeOffering?: OfferingView;
  usdcMockBalance?: bigint;
  cUsdBalanceHandle?: Hex;
  isSettlementOperator?: boolean;
  seriesState?: UserSeriesState | null;
  onRefresh: () => void;
}

export function useDeskReadiness({
  activeOffering,
  usdcMockBalance = 0n,
  cUsdBalanceHandle,
  isSettlementOperator = false,
  seriesState,
  onRefresh,
}: UseDeskReadinessParams): DeskReadinessController {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect, connectors, isPending: isConnecting } = useConnect();
  const { switchChain, isPending: isSwitching } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });
  const { data: walletClient } = useWalletClient();
  const sdk = useZamaSDK();

  const onBscTestnet = isConnected && chainId === BSC_TESTNET_CHAIN_ID;
  const bondAddress = activeOffering?.bondToken;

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

  const isBondOperator = Boolean(seriesState?.isBondOperator);
  const allOperatorsReady =
    isSettlementOperator && (!bondAddress || isBondOperator);

  const hasFunds = Boolean(
    onBscTestnet &&
      ((cUsdBalanceHandle && !isZeroHandle(cUsdBalanceHandle)) ||
        (decryptedBalances.cUsd !== null && decryptedBalances.cUsd > 0n))
  );

  const completedSteps =
    (onBscTestnet ? 1 : 0) +
    (hasFunds ? 1 : 0) +
    (allOperatorsReady ? 1 : 0) +
    (hasPermit ? 1 : 0);

  const connectWallet = useCallback(() => {
    const injectedConn = connectors[0];
    if (injectedConn) connect({ connector: injectedConn });
  }, [connect, connectors]);

  const switchToBscTestnet = useCallback(() => {
    switchChain({ chainId: BSC_TESTNET_CHAIN_ID });
  }, [switchChain]);

  const clearFeedback = useCallback(() => {
    setStatusMsg(null);
    setErrorMsg(null);
    setLastTxHash(null);
  }, []);

  const ensurePermit = useCallback(
    async (onStatus?: (msg: string) => void) => {
      if (!hasPermit) {
        onStatus?.("Awaiting EIP-712 decryption permit signature in wallet...");
        await grantPermitMutation.mutateAsync(permitContracts);
        await refetchPermit();
      }
    },
    [grantPermitMutation, hasPermit, permitContracts, refetchPermit]
  );

  const handleJudgeFunding = useCallback(async () => {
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
  }, [address, onRefresh, publicClient, sdk, walletClient]);

  const handleAuthorizeOperators = useCallback(async () => {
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

      if (bondAddress && !isBondOperator) {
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
  }, [
    activeOffering?.symbol,
    address,
    bondAddress,
    isBondOperator,
    isSettlementOperator,
    onRefresh,
    publicClient,
    walletClient,
  ]);

  // DecryptGate: EIP-712 permit signing happens ONLY on explicit user click.
  const handleDecryptPortfolio = useCallback(async () => {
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
  }, [
    address,
    bondAddress,
    cUsdBalanceHandle,
    grantPermitMutation,
    hasPermit,
    onBscTestnet,
    permitContracts,
    refetchPermit,
    sdk.decryption,
    seriesState?.bondBalanceHandle,
  ]);

  const handleRevokePermit = useCallback(async () => {
    setErrorMsg(null);
    try {
      await revokePermitsMutation.mutateAsync(permitContracts);
      setDecryptedBalances({ cUsd: null, bond: null });
      await refetchPermit();
      setStatusMsg("Decryption permits revoked and local plaintext cleared.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to revoke permits.");
    }
  }, [permitContracts, refetchPermit, revokePermitsMutation]);

  return {
    isConnected,
    address,
    chainId,
    onBscTestnet,
    isConnecting,
    isSwitching,
    usdcMockBalance,
    cUsdBalanceHandle,
    isSettlementOperator,
    isBondOperator,
    allOperatorsReady,
    hasPermit: Boolean(hasPermit),
    decryptedBalances,
    fundingBusy,
    opBusy,
    decryptBusy,
    statusMsg,
    errorMsg,
    lastTxHash,
    completedSteps,
    connectWallet,
    switchToBscTestnet,
    handleJudgeFunding,
    handleAuthorizeOperators,
    handleDecryptPortfolio,
    handleRevokePermit,
    ensurePermit,
    clearFeedback,
  };
}
