import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  type Address,
} from "viem";
import { bscTestnet } from "viem/chains";
import {
  assertSufficientGas,
  BSCSCAN_ADDR_BASE,
  BSCSCAN_BASE_URL,
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_RPC_URL,
  bytecodeByteLength,
  DEPLOYMENT_FILE,
  getDeployerAccount,
  loadArtifact,
  OFFICIAL_CUSDC_MOCK,
  OFFICIAL_USDC_MOCK,
  txRecord,
  writeDeploymentJson,
} from "./lib/bscTestnetEnv.ts";

const USD = 1_000_000n; // 6 decimals

async function main(): Promise<void> {
  const account = getDeployerAccount();
  const useFallbackUsd =
    process.env.USE_FALLBACK_USD?.trim().toLowerCase() === "true";

  const chain = {
    ...bscTestnet,
    rpcUrls: {
      default: { http: [BSC_TESTNET_RPC_URL] },
      public: { http: [BSC_TESTNET_RPC_URL] },
    },
  };

  const publicClient = createPublicClient({
    chain,
    transport: http(BSC_TESTNET_RPC_URL),
  });
  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(BSC_TESTNET_RPC_URL),
  });

  const chainId = await publicClient.getChainId();
  if (chainId !== BSC_TESTNET_CHAIN_ID) {
    throw new Error(
      `Expected chainId ${BSC_TESTNET_CHAIN_ID}, got ${chainId}.`
    );
  }

  console.log("==================================================================");
  console.log("CEDULA · STREAM 2 DEPLOYMENT TO BNB SMART CHAIN TESTNET (97)");
  console.log("==================================================================");
  console.log(`RPC URL:            ${BSC_TESTNET_RPC_URL}`);
  console.log(`Deployer:           ${account.address}`);
  console.log(`Use Fallback cUSD:  ${useFallbackUsd}`);

  const balance = await assertSufficientGas(publicClient, account.address);
  console.log(`Deployer tBNB:      ${formatEther(balance)} tBNB`);

  const usdArtifact = loadArtifact("CedulaUSD");
  const deskArtifact = loadArtifact("CedulaDesk");
  const bondArtifact = loadArtifact("CedulaBond");

  const deskRuntimeBytes = bytecodeByteLength(deskArtifact.deployedBytecode);
  console.log(
    `CedulaDesk runtime bytecode: ${deskRuntimeBytes} bytes (EIP-170 limit: 24,576 bytes)`
  );
  if (deskRuntimeBytes > 24_576) {
    throw new Error(
      `CedulaDesk deployed bytecode (${deskRuntimeBytes}) exceeds EIP-170 limit (24,576).`
    );
  }

  // 1. Deploy standby fallback CedulaUSD
  console.log("\n[1/4] Deploying standby fallback CedulaUSD...");
  const deployUsdHash = await walletClient.deployContract({
    abi: usdArtifact.abi,
    bytecode: usdArtifact.bytecode,
    args: [account.address],
  });
  const usdReceipt = await publicClient.waitForTransactionReceipt({
    hash: deployUsdHash,
  });
  if (usdReceipt.status !== "success" || !usdReceipt.contractAddress) {
    throw new Error(`CedulaUSD deployment failed: ${deployUsdHash}`);
  }
  const fallbackCedulaUSD: Address = usdReceipt.contractAddress;
  console.log(`  CedulaUSD: ${fallbackCedulaUSD} (tx: ${deployUsdHash})`);

  const settlementTokenUsed: Address = useFallbackUsd
    ? fallbackCedulaUSD
    : OFFICIAL_CUSDC_MOCK;
  console.log(
    `  Active settlementToken: ${settlementTokenUsed} (${useFallbackUsd ? "Fallback CedulaUSD" : "Official Zama cUSDCMock"})`
  );

  // 2. Deploy CedulaDesk
  console.log("\n[2/4] Deploying CedulaDesk...");
  const deployDeskHash = await walletClient.deployContract({
    abi: deskArtifact.abi,
    bytecode: deskArtifact.bytecode,
    args: [settlementTokenUsed, account.address],
  });
  const deskReceipt = await publicClient.waitForTransactionReceipt({
    hash: deployDeskHash,
  });
  if (deskReceipt.status !== "success" || !deskReceipt.contractAddress) {
    throw new Error(`CedulaDesk deployment failed: ${deployDeskHash}`);
  }
  const cedulaDesk: Address = deskReceipt.contractAddress;
  console.log(`  CedulaDesk: ${cedulaDesk} (tx: ${deployDeskHash})`);

  // 3. Deploy Series #1 CedulaBond (91-day / 13-week Commercial Paper Note)
  const latestBlock = await publicClient.getBlock();
  const now = BigInt(latestBlock.timestamp);
  const openTimestamp = now;
  const closeTimestamp = now + 7n * 86_400n;
  const maturityTimestamp = now + 91n * 86_400n;

  console.log("\n[3/4] Deploying CedulaBond Series #1 (CDL-13W-27A)...");
  const deployBondHash = await walletClient.deployContract({
    abi: bondArtifact.abi,
    bytecode: bondArtifact.bytecode,
    args: [
      "Cedula 13-Week Commercial Paper Note 2027A",
      "CDL-13W-27A",
      "",
      account.address,
      cedulaDesk,
      maturityTimestamp,
    ],
  });
  const bondReceipt = await publicClient.waitForTransactionReceipt({
    hash: deployBondHash,
  });
  if (bondReceipt.status !== "success" || !bondReceipt.contractAddress) {
    throw new Error(`CedulaBond deployment failed: ${deployBondHash}`);
  }
  const cedulaBondSeries1: Address = bondReceipt.contractAddress;
  console.log(`  CedulaBond #1: ${cedulaBondSeries1} (tx: ${deployBondHash})`);

  // 4. Create Series #1 Offering ($1,000,000 matching official USDCMock $1M/tx mint cap)
  const offeringAmount = 1_000_000n * USD;
  const nonCompCapPerUser = 250_000n * USD;
  const termDays = 91;
  const baseRateBps = 425;
  const tickStepBps = 5;
  const repoHaircutBps = 200;
  const repoRateBps = 480;

  console.log("\n[4/4] Creating Offering Series #1 on CedulaDesk...");
  const createOfferingHash = await walletClient.writeContract({
    address: cedulaDesk,
    abi: deskArtifact.abi,
    functionName: "createOffering",
    args: [
      {
        bondToken: cedulaBondSeries1,
        offeringAmount,
        termDays,
        baseRateBps,
        tickStepBps,
        nonCompCapPerUser,
        openTimestamp,
        closeTimestamp,
        maturityTimestamp,
        repoHaircutBps,
        repoRateBps,
        auditor: account.address,
      },
    ],
  });
  const offeringReceipt = await publicClient.waitForTransactionReceipt({
    hash: createOfferingHash,
  });
  if (offeringReceipt.status !== "success") {
    throw new Error(`createOffering failed: ${createOfferingHash}`);
  }
  console.log(`  createOffering #1 tx: ${createOfferingHash}`);

  const deployment = {
    network: "bscTestnet",
    chainId: BSC_TESTNET_CHAIN_ID,
    rpcUrl: BSC_TESTNET_RPC_URL,
    explorerBaseUrl: BSCSCAN_BASE_URL,
    deployedAt: new Date().toISOString(),
    deployer: account.address,
    contracts: {
      officialCUSDCMock: OFFICIAL_CUSDC_MOCK,
      officialUSDCMock: OFFICIAL_USDC_MOCK,
      settlementTokenUsed,
      settlementMode: useFallbackUsd ? "fallbackCedulaUSD" : "officialCUSDCMock",
      fallbackCedulaUSD,
      cedulaDesk,
      cedulaBondSeries1,
    },
    contractExplorerUrls: {
      officialCUSDCMock: `${BSCSCAN_ADDR_BASE}${OFFICIAL_CUSDC_MOCK}`,
      officialUSDCMock: `${BSCSCAN_ADDR_BASE}${OFFICIAL_USDC_MOCK}`,
      fallbackCedulaUSD: `${BSCSCAN_ADDR_BASE}${fallbackCedulaUSD}`,
      cedulaDesk: `${BSCSCAN_ADDR_BASE}${cedulaDesk}`,
      cedulaBondSeries1: `${BSCSCAN_ADDR_BASE}${cedulaBondSeries1}`,
    },
    bytecodeBytes: {
      cedulaDeskRuntime: deskRuntimeBytes,
      eip170Limit: 24576,
    },
    deploymentTxs: {
      deployFallbackCedulaUSD: txRecord(deployUsdHash),
      deployCedulaDesk: txRecord(deployDeskHash),
      deployCedulaBondSeries1: txRecord(deployBondHash),
      createOfferingSeries1: txRecord(createOfferingHash),
    },
    series1: {
      seriesId: 1,
      name: "Cedula 13-Week Commercial Paper Note 2027A",
      symbol: "CDL-13W-27A",
      bondToken: cedulaBondSeries1,
      offeringAmount: offeringAmount.toString(),
      maxCompetitiveAward: ((offeringAmount * 35n) / 100n).toString(),
      nonCompCapPerUser: nonCompCapPerUser.toString(),
      termDays,
      baseRateBps,
      tickStepBps,
      openTimestamp: openTimestamp.toString(),
      closeTimestamp: closeTimestamp.toString(),
      maturityTimestamp: maturityTimestamp.toString(),
      repoHaircutBps,
      repoRateBps,
      auditor: account.address,
    },
  };

  writeDeploymentJson(deployment);
  console.log(`\nSaved deployment record to ${DEPLOYMENT_FILE}`);
}

main().catch((err) => {
  console.error("\nDEPLOY ERROR:", err instanceof Error ? err.message : err);
  process.exit(1);
});
