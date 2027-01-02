import type { Address, Hex } from "viem";

export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_TESTNET_RPC_URL = "https://bsc-testnet.bnbchain.org";
export const BSC_TESTNET_RPC_URLS = [
  "https://bsc-testnet.bnbchain.org",
  "https://bsc-prebsc-dataseed.bnbchain.org",
  "https://bsc-testnet-rpc.publicnode.com",
] as const;
export const BSCSCAN_BASE_URL = "https://testnet.bscscan.com";

// Deployed live on BNB Smart Chain Testnet (Chain ID 97) — verified in deployments/bscTestnet.json
export const CONTRACTS = {
  cedulaDesk: "0xc2d6e68b3c57bc141f77b777f8af648f31c001f7" as Address,
  officialCUSDCMock: "0xbD875FBC6048461f703691793049Da082CeF9e78" as Address,
  officialUSDCMock: "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC" as Address,
  fallbackCedulaUSD: "0xa3d26114fa3ee38b6c358860594381cd4f3e92ad" as Address,
  series1Bond: "0x935b1ebb8df3111325ede567b18df99b7346dde4" as Address,
  series2Bond: "0x14b2c463438f57c2c70fb3397bb8342f41fd0802" as Address,
  series3Bond: "0xb293f7b62af6bc98ba93dc9697fd9013cd48b061" as Address,
  smokeDealer: "0x9cc7FEec13a71fb3D925363A6a8F9f8b039520f5" as Address,
  independentAuditor: "0x5f6CfFe0380D640B43892B3A609139611655eF05" as Address,
  independentDealer: "0x1b17f585E3Ad10B0FE67F66E654cCeA24AfdDAE6" as Address,
} as const;

export const SOURCIFY_CEDULA_DESK_URL =
  "https://sourcify.dev/server/repo-ui/97/0xc2d6e68b3c57bc141f77b777f8af648f31c001f7";

export const DEPLOYMENT_TX_LINKS = {
  deployCedulaDesk: `${BSCSCAN_BASE_URL}/tx/0x6ef73c7bd25ab9bcff800e33e7d6dd1a70129aec21370145da7bfda5743e4222`,
  finalizeClearingSeries1: `${BSCSCAN_BASE_URL}/tx/0x77d38b0f77a26ff33eacb30f621b3443add254c65dfd16a41bd14d5576de3104`,
  settleTenderSeries1: `${BSCSCAN_BASE_URL}/tx/0xdb1f393dac293843077084d2f897054eac48ce5d0a96f3e6f58f06ff2bdb07d1`,
  openRepoSeries1: `${BSCSCAN_BASE_URL}/tx/0x5fbbc620e03c5601b2a8628e3e41cba242bf1e6c352116a401aa27c879d73edd`,
  repayRepoSeries1: `${BSCSCAN_BASE_URL}/tx/0xc046479e8c99aac5c95756ae3e247f949f3b06078a03010c79707f6b655c3f43`,
  createOfferingSeries2: `${BSCSCAN_BASE_URL}/tx/0xc984d8682225ebd4462744a24cc4efd9b9622aedcea4584ed01c58ce6f5a34d6`,
} as const;

export const ZERO_HANDLE: Hex =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

export const ZERO_ADDRESS: Address =
  "0x0000000000000000000000000000000000000000";

export const USD_UNIT = 1_000_000n;
export const OFFICIAL_USDC_MINT_MAX = 1_000_000n * USD_UNIT; // Verified live cap on USDCMock

export function bscScanTx(hash: string): string {
  return `${BSCSCAN_BASE_URL}/tx/${hash}`;
}

export function bscScanAddress(address: string): string {
  return `${BSCSCAN_BASE_URL}/address/${address}`;
}
