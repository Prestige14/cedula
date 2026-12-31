import { useQuery } from "@tanstack/react-query";
import { parseAbiItem } from "viem";
import { usePublicClient } from "wagmi";
import {
  BSC_TESTNET_CHAIN_ID,
  bscScanTx,
  CONTRACTS,
  DEPLOYMENT_TX_LINKS,
} from "../lib/contracts.ts";

export type ProofKind = "clearing" | "settlement" | "repo" | "redemption";

export interface SeriesProofLinks {
  clearingTx?: string;
  settlementTx?: string;
  repoTx?: string;
  redemptionTx?: string;
}

type StoredProofMap = Record<string, Partial<Record<ProofKind, string>>>;

const STORAGE_KEY = "cedula:series-proofs:v1";

const CLEARING_FINALIZED_EVENT = parseAbiItem(
  "event ClearingFinalized(uint256 indexed seriesId, uint8 stopOutTick, uint16 highRateBps, uint64 allottedAtHighBps, uint64 pricePer100, uint64 investmentRateMilliPct, uint64 bidToCoverBps)"
);
const TENDER_SETTLED_EVENT = parseAbiItem(
  "event TenderSettled(uint256 indexed seriesId, address indexed bidder)"
);
const REPO_OPENED_EVENT = parseAbiItem(
  "event RepoOpened(uint256 indexed repoId, uint256 indexed seriesId, address indexed borrower, uint32 repoDays)"
);
const BOND_REDEEMED_EVENT = parseAbiItem(
  "event BondRedeemed(uint256 indexed seriesId, address indexed holder)"
);

function readStoredProofs(): StoredProofMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as StoredProofMap) : {};
  } catch {
    return {};
  }
}

export function recordSeriesProofTx(
  seriesId: bigint,
  kind: ProofKind,
  txHash: string
): void {
  try {
    const map = readStoredProofs();
    const key = seriesId.toString();
    map[key] = { ...(map[key] ?? {}), [kind]: txHash };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors (private browsing / quota).
  }
}

function toExplorerUrl(hashOrUrl?: string): string | undefined {
  if (!hashOrUrl) return undefined;
  if (hashOrUrl.startsWith("https://")) return hashOrUrl;
  return bscScanTx(hashOrUrl);
}

export function useSeriesProofs(seriesId?: bigint): SeriesProofLinks {
  const publicClient = usePublicClient({ chainId: BSC_TESTNET_CHAIN_ID });

  const query = useQuery({
    queryKey: ["cedula", "series-proofs", CONTRACTS.cedulaDesk, seriesId?.toString()],
    enabled: Boolean(publicClient && seriesId !== undefined),
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<SeriesProofLinks> => {
      const targetId = seriesId!;
      const stored = readStoredProofs()[targetId.toString()] ?? {};

      const series1Fallback: SeriesProofLinks =
        targetId === 1n
          ? {
              clearingTx: DEPLOYMENT_TX_LINKS.finalizeClearingSeries1,
              settlementTx: DEPLOYMENT_TX_LINKS.settleTenderSeries1,
              repoTx: DEPLOYMENT_TX_LINKS.openRepoSeries1,
            }
          : {};

      const live: SeriesProofLinks = {};

      if (publicClient) {
        try {
          const latestBlock = await publicClient.getBlockNumber();
          const fetchRange = async (windowBlocks: bigint) => {
            const fromBlock =
              latestBlock > windowBlocks ? latestBlock - windowBlocks : 0n;
            return Promise.all([
              publicClient.getLogs({
                address: CONTRACTS.cedulaDesk,
                event: CLEARING_FINALIZED_EVENT,
                args: { seriesId: targetId },
                fromBlock,
                toBlock: latestBlock,
              }),
              publicClient.getLogs({
                address: CONTRACTS.cedulaDesk,
                event: TENDER_SETTLED_EVENT,
                args: { seriesId: targetId },
                fromBlock,
                toBlock: latestBlock,
              }),
              publicClient.getLogs({
                address: CONTRACTS.cedulaDesk,
                event: REPO_OPENED_EVENT,
                args: { seriesId: targetId },
                fromBlock,
                toBlock: latestBlock,
              }),
              publicClient.getLogs({
                address: CONTRACTS.cedulaDesk,
                event: BOND_REDEEMED_EVENT,
                args: { seriesId: targetId },
                fromBlock,
                toBlock: latestBlock,
              }),
            ]);
          };

          let logs;
          try {
            logs = await fetchRange(45_000n);
          } catch {
            logs = await fetchRange(10_000n);
          }

          const [clearingLogs, settlementLogs, repoLogs, redemptionLogs] = logs;
          const lastClearing = clearingLogs[clearingLogs.length - 1]?.transactionHash;
          const lastSettlement =
            settlementLogs[settlementLogs.length - 1]?.transactionHash;
          const lastRepo = repoLogs[repoLogs.length - 1]?.transactionHash;
          const lastRedemption =
            redemptionLogs[redemptionLogs.length - 1]?.transactionHash;

          if (lastClearing) live.clearingTx = bscScanTx(lastClearing);
          if (lastSettlement) live.settlementTx = bscScanTx(lastSettlement);
          if (lastRepo) live.repoTx = bscScanTx(lastRepo);
          if (lastRedemption) live.redemptionTx = bscScanTx(lastRedemption);
        } catch {
          // RPC rejected log query cleanly; fall back to local cache / Series #1 deployment links.
        }
      }

      return {
        clearingTx:
          live.clearingTx ??
          toExplorerUrl(stored.clearing) ??
          series1Fallback.clearingTx,
        settlementTx:
          live.settlementTx ??
          toExplorerUrl(stored.settlement) ??
          series1Fallback.settlementTx,
        repoTx:
          live.repoTx ?? toExplorerUrl(stored.repo) ?? series1Fallback.repoTx,
        redemptionTx: live.redemptionTx ?? toExplorerUrl(stored.redemption),
      };
    },
  });

  if (query.data) return query.data;

  // Immediate optimistic fallback while loading
  if (seriesId === undefined) return {};
  const stored = readStoredProofs()[seriesId.toString()] ?? {};
  return {
    clearingTx:
      toExplorerUrl(stored.clearing) ??
      (seriesId === 1n ? DEPLOYMENT_TX_LINKS.finalizeClearingSeries1 : undefined),
    settlementTx:
      toExplorerUrl(stored.settlement) ??
      (seriesId === 1n ? DEPLOYMENT_TX_LINKS.settleTenderSeries1 : undefined),
    repoTx:
      toExplorerUrl(stored.repo) ??
      (seriesId === 1n ? DEPLOYMENT_TX_LINKS.openRepoSeries1 : undefined),
    redemptionTx: toExplorerUrl(stored.redemption),
  };
}
