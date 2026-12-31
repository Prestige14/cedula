import { useQuery } from "@tanstack/react-query";
import type { Address, Hex } from "viem";
import { useAccount, useChainId, usePublicClient } from "wagmi";
import { CEDULA_DESK_ABI, ERC20_MOCK_ABI, ERC7984_ABI } from "../lib/abis.ts";
import { BSC_TESTNET_CHAIN_ID, CONTRACTS, ZERO_HANDLE } from "../lib/contracts.ts";
import { NUM_TICKS } from "../lib/treasuryMath.ts";

export type PhaseName = "None" | "Open" | "RevealPending" | "Finalized";
const PHASE_MAP: PhaseName[] = ["None", "Open", "RevealPending", "Finalized"];

export interface OfferingView {
  seriesId: bigint;
  bondToken: Address;
  name: string;
  symbol: string;
  offeringAmount: bigint;
  maxCompetitiveAward: bigint;
  termDays: number;
  baseRateBps: number;
  tickStepBps: number;
  nonCompCapPerUser: bigint;
  openTimestamp: bigint;
  closeTimestamp: bigint;
  maturityTimestamp: bigint;
  repoHaircutBps: number;
  repoRateBps: number;
  auditor: Address;
  phase: PhaseName;
  nonCompHandle: Hex;
  redemptionReserveHandle: Hex;
  bucketHandles: Hex[];
  clearingHandles: Hex[];
  clearingResults: {
    stopOutTick: number;
    highRateBps: number;
    lowRateBps: number;
    medianRateBps: number;
    allottedAtHighBps: bigint;
    nonCompProrationBps: bigint;
    discountPer100: bigint;
    pricePer100: bigint;
    investmentRateMilliPct: bigint;
    bidToCoverBps: bigint;
    clearNonCompTotal: bigint;
    clearCompTotal: bigint;
    acceptedNonComp: bigint;
    acceptedComp: bigint;
    clearBuckets: bigint[];
  };
}

export interface RepoPositionView {
  repoId: bigint;
  seriesId: bigint;
  borrower: Address;
  openedAt: bigint;
  maturityTimestamp: bigint;
  repoDays: number;
  active: boolean;
  pledgedPar: Hex;
  purchasePrice: Hex;
  repurchasePrice: Hex;
}

export interface UserSeriesState {
  bondBalanceHandle: Hex;
  isBondOperator: boolean;
  hasParticipated: boolean;
  wonParHandle: Hex;
  refundHandle: Hex;
  settled: boolean;
  compTotalHandle: Hex;
  nonCompBidHandle: Hex;
  escrowedHandle: Hex;
  lastBidTickHandle: Hex;
}

export function useDeskOverview() {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });

  return useQuery({
    queryKey: ["cedula", "overview", CONTRACTS.cedulaDesk],
    enabled: Boolean(publicClient),
    staleTime: 10_000,
    refetchInterval: 20_000,
    queryFn: async () => {
      if (!publicClient) throw new Error("RPC client unavailable");

      const [owner, nextSeriesId, nextRepoId, repoPoolHandle] = await Promise.all([
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "owner",
        }) as Promise<Address>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "nextSeriesId",
        }) as Promise<bigint>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "nextRepoId",
        }) as Promise<bigint>,
        publicClient.readContract({
          address: CONTRACTS.cedulaDesk,
          abi: CEDULA_DESK_ABI,
          functionName: "getRepoLiquidityPool",
        }) as Promise<Hex>,
      ]);

      const seriesIds: bigint[] = [];
      for (let i = nextSeriesId; i >= 1n; i--) {
        seriesIds.push(i);
      }

      const offerings: OfferingView[] = await Promise.all(
        seriesIds.map(async (seriesId) => {
          const [rawOff, results, clearingHandles, nonCompHandle, redemptionReserveHandle, ...bucketHandles] =
            await Promise.all([
              publicClient.readContract({
                address: CONTRACTS.cedulaDesk,
                abi: CEDULA_DESK_ABI,
                functionName: "getOffering",
                args: [seriesId],
              }) as Promise<{
                bondToken: Address;
                offeringAmount: bigint;
                maxCompetitiveAward: bigint;
                termDays: number;
                baseRateBps: number;
                tickStepBps: number;
                nonCompCapPerUser: bigint;
                openTimestamp: bigint;
                closeTimestamp: bigint;
                maturityTimestamp: bigint;
                repoHaircutBps: number;
                repoRateBps: number;
                auditor: Address;
                phase: number;
              }>,
              publicClient.readContract({
                address: CONTRACTS.cedulaDesk,
                abi: CEDULA_DESK_ABI,
                functionName: "getClearingResults",
                args: [seriesId],
              }) as Promise<{
                stopOutTick: number;
                highRateBps: number;
                lowRateBps: number;
                medianRateBps: number;
                allottedAtHighBps: bigint;
                nonCompProrationBps: bigint;
                discountPer100: bigint;
                pricePer100: bigint;
                investmentRateMilliPct: bigint;
                bidToCoverBps: bigint;
                clearNonCompTotal: bigint;
                clearCompTotal: bigint;
                acceptedNonComp: bigint;
                acceptedComp: bigint;
                clearBuckets: readonly bigint[];
              }>,
              publicClient.readContract({
                address: CONTRACTS.cedulaDesk,
                abi: CEDULA_DESK_ABI,
                functionName: "getClearingHandles",
                args: [seriesId],
              }) as Promise<readonly Hex[]>,
              publicClient.readContract({
                address: CONTRACTS.cedulaDesk,
                abi: CEDULA_DESK_ABI,
                functionName: "getNonCompTotal",
                args: [seriesId],
              }) as Promise<Hex>,
              publicClient.readContract({
                address: CONTRACTS.cedulaDesk,
                abi: CEDULA_DESK_ABI,
                functionName: "getRedemptionReserve",
                args: [seriesId],
              }) as Promise<Hex>,
              ...Array.from({ length: NUM_TICKS }, (_, tick) =>
                publicClient.readContract({
                  address: CONTRACTS.cedulaDesk,
                  abi: CEDULA_DESK_ABI,
                  functionName: "getBucketDemand",
                  args: [seriesId, tick],
                }) as Promise<Hex>
              ),
            ]);

          const [name, symbol] = await Promise.all([
            publicClient.readContract({
              address: rawOff.bondToken,
              abi: ERC7984_ABI,
              functionName: "name",
            }) as Promise<string>,
            publicClient.readContract({
              address: rawOff.bondToken,
              abi: ERC7984_ABI,
              functionName: "symbol",
            }) as Promise<string>,
          ]);

          return {
            seriesId,
            bondToken: rawOff.bondToken,
            name,
            symbol,
            offeringAmount: rawOff.offeringAmount,
            maxCompetitiveAward: rawOff.maxCompetitiveAward,
            termDays: Number(rawOff.termDays),
            baseRateBps: Number(rawOff.baseRateBps),
            tickStepBps: Number(rawOff.tickStepBps),
            nonCompCapPerUser: rawOff.nonCompCapPerUser,
            openTimestamp: rawOff.openTimestamp,
            closeTimestamp: rawOff.closeTimestamp,
            maturityTimestamp: rawOff.maturityTimestamp,
            repoHaircutBps: Number(rawOff.repoHaircutBps),
            repoRateBps: Number(rawOff.repoRateBps),
            auditor: rawOff.auditor,
            phase: PHASE_MAP[Number(rawOff.phase)] ?? "None",
            nonCompHandle: nonCompHandle ?? ZERO_HANDLE,
            redemptionReserveHandle: redemptionReserveHandle ?? ZERO_HANDLE,
            bucketHandles: bucketHandles as Hex[],
            clearingHandles: [...clearingHandles],
            clearingResults: {
              ...results,
              stopOutTick: Number(results.stopOutTick),
              highRateBps: Number(results.highRateBps),
              lowRateBps: Number(results.lowRateBps),
              medianRateBps: Number(results.medianRateBps),
              clearBuckets: [...results.clearBuckets],
            },
          };
        })
      );

      const repoIds: bigint[] = [];
      for (let r = nextRepoId; r >= 1n; r--) {
        repoIds.push(r);
      }

      const repoPositions: RepoPositionView[] = await Promise.all(
        repoIds.map(async (repoId) => {
          const pos = (await publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getRepoPosition",
            args: [repoId],
          })) as {
            seriesId: bigint;
            borrower: Address;
            openedAt: bigint;
            maturityTimestamp: bigint;
            repoDays: number;
            active: boolean;
            pledgedPar: Hex;
            purchasePrice: Hex;
            repurchasePrice: Hex;
          };
          return {
            repoId,
            seriesId: pos.seriesId,
            borrower: pos.borrower,
            openedAt: pos.openedAt,
            maturityTimestamp: pos.maturityTimestamp,
            repoDays: Number(pos.repoDays),
            active: pos.active,
            pledgedPar: pos.pledgedPar,
            purchasePrice: pos.purchasePrice,
            repurchasePrice: pos.repurchasePrice,
          };
        })
      );

      return {
        owner,
        nextSeriesId,
        nextRepoId,
        repoPoolHandle,
        offerings,
        repoPositions,
      };
    },
  });
}

export function useUserDeskState(activeOffering?: OfferingView) {
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });

  return useQuery({
    queryKey: [
      "cedula",
      "user",
      chainId,
      address ?? "none",
      activeOffering?.seriesId.toString() ?? "0",
      activeOffering?.bondToken ?? "none",
    ],
    enabled: Boolean(publicClient && address),
    staleTime: 6_000,
    refetchInterval: 15_000,
    queryFn: async () => {
      if (!publicClient || !address) throw new Error("No wallet connected");

      const [usdcMockBalance, cUsdBalanceHandle, isSettlementOperator] =
        await Promise.all([
          publicClient.readContract({
            address: CONTRACTS.officialUSDCMock,
            abi: ERC20_MOCK_ABI,
            functionName: "balanceOf",
            args: [address],
          }) as Promise<bigint>,
          publicClient.readContract({
            address: CONTRACTS.officialCUSDCMock,
            abi: ERC7984_ABI,
            functionName: "confidentialBalanceOf",
            args: [address],
          }) as Promise<Hex>,
          publicClient.readContract({
            address: CONTRACTS.officialCUSDCMock,
            abi: ERC7984_ABI,
            functionName: "isOperator",
            args: [address, CONTRACTS.cedulaDesk],
          }) as Promise<boolean>,
        ]);

      let seriesState: UserSeriesState | null = null;
      if (activeOffering) {
        const [
          bondBalanceHandle,
          isBondOperator,
          hasParticipated,
          settlement,
          compTotalHandle,
          nonCompBidHandle,
          escrowedHandle,
          lastBidTickHandle,
        ] = await Promise.all([
          publicClient.readContract({
            address: activeOffering.bondToken,
            abi: ERC7984_ABI,
            functionName: "confidentialBalanceOf",
            args: [address],
          }) as Promise<Hex>,
          publicClient.readContract({
            address: activeOffering.bondToken,
            abi: ERC7984_ABI,
            functionName: "isOperator",
            args: [address, CONTRACTS.cedulaDesk],
          }) as Promise<boolean>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "hasParticipated",
            args: [activeOffering.seriesId, address],
          }) as Promise<boolean>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getUserSettlement",
            args: [activeOffering.seriesId, address],
          }) as Promise<readonly [Hex, Hex, boolean]>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getUserCompTotal",
            args: [activeOffering.seriesId, address],
          }) as Promise<Hex>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getUserNonCompBid",
            args: [activeOffering.seriesId, address],
          }) as Promise<Hex>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getUserEscrowed",
            args: [activeOffering.seriesId, address],
          }) as Promise<Hex>,
          publicClient.readContract({
            address: CONTRACTS.cedulaDesk,
            abi: CEDULA_DESK_ABI,
            functionName: "getUserLastBidTick",
            args: [activeOffering.seriesId, address],
          }) as Promise<Hex>,
        ]);

        seriesState = {
          bondBalanceHandle,
          isBondOperator,
          hasParticipated,
          wonParHandle: settlement[0],
          refundHandle: settlement[1],
          settled: settlement[2],
          compTotalHandle,
          nonCompBidHandle,
          escrowedHandle,
          lastBidTickHandle,
        };
      }

      return {
        usdcMockBalance,
        cUsdBalanceHandle,
        isSettlementOperator,
        seriesState,
      };
    },
  });
}
