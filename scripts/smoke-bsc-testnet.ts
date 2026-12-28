import assert from "node:assert/strict";
import {
  ZamaSDK,
  type ClearValue,
  type EncryptedValue,
} from "@zama-fhe/sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/sdk/viem";
import { bscTestnet as zamaBscTestnet, node, type FheChain } from "@zama-fhe/sdk/node";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  type Address,
  type Hex,
} from "viem";
import { bscTestnet } from "viem/chains";
import {
  assertSufficientGas,
  BSCSCAN_ADDR_BASE,
  BSC_TESTNET_CHAIN_ID,
  BSC_TESTNET_RPC_URL,
  DEPLOYMENT_FILE,
  ERC20_MOCK_ABI,
  ERC7984_MINIMAL_ABI,
  getDeployerAccount,
  loadArtifact,
  OFFICIAL_CUSDC_MOCK,
  OFFICIAL_USDC_MOCK,
  readDeploymentJson,
  txRecord,
  writeDeploymentJson,
} from "./lib/bscTestnetEnv.ts";

const USD = 1_000_000n; // 6 decimals

interface DeploymentFile {
  network: string;
  chainId: number;
  rpcUrl: string;
  explorerBaseUrl: string;
  deployedAt: string;
  deployer: Address;
  contracts: {
    officialCUSDCMock: Address;
    officialUSDCMock: Address;
    settlementTokenUsed: Address;
    settlementMode: "officialCUSDCMock" | "fallbackCedulaUSD";
    fallbackCedulaUSD: Address;
    cedulaDesk: Address;
    cedulaBondSeries1: Address;
    cedulaBondSeries2?: Address;
  };
  contractExplorerUrls: Record<string, string>;
  bytecodeBytes: Record<string, number>;
  deploymentTxs: Record<string, { hash: Hex; bscScanUrl: string }>;
  series1: Record<string, unknown>;
  series2?: Record<string, unknown>;
  smokeTest?: Record<string, unknown>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retries async Relayer/Coprocessor decryption calls with backoff because
 * live FHEVM Coprocessor & KMS evaluate ciphertexts asynchronously after mining.
 */
async function withBackoff<T>(
  label: string,
  fn: () => Promise<T>,
  opts: { initialDelayMs?: number; intervalMs?: number; maxWaitMs?: number } = {}
): Promise<T> {
  const initialDelayMs = opts.initialDelayMs ?? 5_000;
  const intervalMs = opts.intervalMs ?? 5_000;
  const maxWaitMs = opts.maxWaitMs ?? 90_000;
  const startedAt = Date.now();

  if (initialDelayMs > 0) {
    console.log(`  [wait] Waiting ${initialDelayMs / 1000}s before ${label}...`);
    await sleep(initialDelayMs);
  }

  let attempt = 0;
  let lastErr: unknown;
  while (Date.now() - startedAt <= maxWaitMs) {
    attempt++;
    try {
      const result = await fn();
      console.log(`  [ok] ${label} succeeded on attempt #${attempt}`);
      return result;
    } catch (err) {
      lastErr = err;
      const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
      const msg = err instanceof Error ? err.message : String(err);
      if (Date.now() - startedAt + intervalMs > maxWaitMs) {
        break;
      }
      console.log(
        `  [retry ${attempt} @ ${elapsedSec}s] ${label} not ready yet (${msg.slice(0, 140)}). Retrying in ${intervalMs / 1000}s...`
      );
      await sleep(intervalMs);
    }
  }

  throw new Error(
    `${label} failed after ${Math.round((Date.now() - startedAt) / 1000)}s (${attempt} attempts): ${
      lastErr instanceof Error ? lastErr.message : String(lastErr)
    }`
  );
}

function lookupClearValue(
  record: Record<string, ClearValue>,
  handle: string
): bigint {
  const direct = record[handle];
  if (direct !== undefined) return BigInt(direct as bigint | number | string);
  const lower = handle.toLowerCase();
  for (const [k, v] of Object.entries(record)) {
    if (k.toLowerCase() === lower) {
      return BigInt(v as bigint | number | string);
    }
  }
  throw new Error(`Missing clear value for handle ${handle}`);
}

async function main(): Promise<void> {
  const account = getDeployerAccount();
  const deployment = readDeploymentJson<DeploymentFile>();
  if (deployment.chainId !== BSC_TESTNET_CHAIN_ID) {
    throw new Error(`Deployment file chainId mismatch: ${deployment.chainId}`);
  }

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

  const gasBal = await assertSufficientGas(publicClient, account.address);
  console.log("==================================================================");
  console.log("CEDULA · STREAM 2 LIVE KMS/RELAYER SMOKE PROOF (BSC TESTNET 97)");
  console.log("==================================================================");
  console.log(`Signer:           ${account.address}`);
  console.log(`tBNB Balance:     ${formatEther(gasBal)} tBNB`);
  console.log(`CedulaDesk:       ${deployment.contracts.cedulaDesk}`);
  console.log(`CedulaBond #1:    ${deployment.contracts.cedulaBondSeries1}`);
  console.log(`Settlement Token: ${deployment.contracts.settlementTokenUsed} (${deployment.contracts.settlementMode})`);

  const cedulaBscChain = {
    ...zamaBscTestnet,
    network: BSC_TESTNET_RPC_URL,
  } as const satisfies FheChain;

  const sdk = new ZamaSDK(
    createZamaConfig({
      chains: [cedulaBscChain],
      publicClient,
      walletClient,
      relayers: {
        [cedulaBscChain.id]: node({ timeout: 90_000 }),
      },
    })
  );

  const deskAddress = deployment.contracts.cedulaDesk;
  const bond1Address = deployment.contracts.cedulaBondSeries1;
  const settlementAddress = deployment.contracts.settlementTokenUsed;
  const deskAbi = loadArtifact("CedulaDesk").abi;
  const usdAbi = loadArtifact("CedulaUSD").abi;
  const bondAbi = loadArtifact("CedulaBond").abi;

  const txs: Record<string, { hash: Hex; bscScanUrl: string }> = {};
  const seriesId = 1n;

  async function waitOk(hash: Hex, label: string) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      throw new Error(`${label} reverted (tx: ${hash})`);
    }
    console.log(`  [tx] ${label}: ${hash}`);
    return receipt;
  }

  try {
    // 1. Mint & Shield $1,000,000 settlement balance
    console.log("\n[1/11] Minting & shielding $1,000,000 settlement liquidity...");
    const mintAmount = 1_000_000n * USD;
    if (deployment.contracts.settlementMode === "officialCUSDCMock") {
      const mintHash = await walletClient.writeContract({
        address: OFFICIAL_USDC_MOCK,
        abi: ERC20_MOCK_ABI,
        functionName: "mint",
        args: [account.address, mintAmount],
      });
      await waitOk(mintHash, "USDCMock.mint($1M)");
      txs.mintUSDCMock = txRecord(mintHash);

      const wrapped = sdk.createWrappedToken(OFFICIAL_CUSDC_MOCK);
      const shieldResult = await wrapped.shield(mintAmount, {
        approvalStrategy: "exact",
      });
      console.log(`  [tx] cUSDCMock.shield($1M): ${shieldResult.txHash}`);
      txs.shieldCUSDCMock = txRecord(shieldResult.txHash);
    } else {
      const faucetHash = await walletClient.writeContract({
        address: settlementAddress,
        abi: usdAbi,
        functionName: "faucetMint",
        args: [account.address, mintAmount],
      });
      await waitOk(faucetHash, "CedulaUSD.faucetMint($1M)");
      txs.faucetMintCedulaUSD = txRecord(faucetHash);
    }

    // 2. ERC-7984 Operator Setup on settlement token & bond token
    console.log("\n[2/11] Setting ERC-7984 operators for CedulaDesk...");
    const block = await publicClient.getBlock();
    const until = Number(BigInt(block.timestamp) + 365n * 86_400n);

    const opUsdHash = await walletClient.writeContract({
      address: settlementAddress,
      abi: ERC7984_MINIMAL_ABI,
      functionName: "setOperator",
      args: [deskAddress, until],
    });
    await waitOk(opUsdHash, "settlementToken.setOperator");
    txs.setOperatorSettlement = txRecord(opUsdHash);

    const opBondHash = await walletClient.writeContract({
      address: bond1Address,
      abi: ERC7984_MINIMAL_ABI,
      functionName: "setOperator",
      args: [deskAddress, until],
    });
    await waitOk(opBondHash, "CedulaBond#1.setOperator");
    txs.setOperatorBond1 = txRecord(opBondHash);

    // 3. Submit encrypted non-competitive tender ($100,000)
    console.log("\n[3/11] Encrypting & submitting Non-Competitive Tender ($100,000)...");
    const nonCompPar = 100_000n * USD;
    const encNonComp = await sdk.encrypt({
      values: [{ value: nonCompPar, type: "euint64" }],
      contractAddress: deskAddress,
      userAddress: account.address,
    });
    const nonCompHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "submitNonCompetitiveTender",
      args: [seriesId, encNonComp.encryptedValues[0] as Hex, encNonComp.inputProof],
    });
    await waitOk(nonCompHash, "submitNonCompetitiveTender($100k)");
    txs.submitNonCompetitiveTender = txRecord(nonCompHash);

    // 4. Submit double-encrypted competitive tender (Tick 4 = 4.45%, $300,000)
    console.log("\n[4/11] Encrypting & submitting Competitive Tender (Tick 4 / 4.45%, $300,000)...");
    const compTick = 4n;
    const compPar = 300_000n * USD;
    const encComp = await sdk.encrypt({
      values: [
        { value: compTick, type: "euint8" },
        { value: compPar, type: "euint64" },
      ],
      contractAddress: deskAddress,
      userAddress: account.address,
    });
    const compHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "submitCompetitiveTender",
      args: [
        seriesId,
        encComp.encryptedValues[0] as Hex,
        encComp.encryptedValues[1] as Hex,
        encComp.inputProof,
      ],
    });
    await waitOk(compHash, "submitCompetitiveTender(Tick 4, $300k)");
    txs.submitCompetitiveTender = txRecord(compHash);

    // 5. Fund Repo Liquidity Pool ($400,000)
    console.log("\n[5/11] Encrypting & funding Repo Liquidity Pool ($400,000)...");
    const repoPoolAmount = 400_000n * USD;
    const encPool = await sdk.encrypt({
      values: [{ value: repoPoolAmount, type: "euint64" }],
      contractAddress: deskAddress,
      userAddress: account.address,
    });
    const poolHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "fundRepoPool",
      args: [encPool.encryptedValues[0] as Hex, encPool.inputProof],
    });
    await waitOk(poolHash, "fundRepoPool($400k)");
    txs.fundRepoPool = txRecord(poolHash);

    // 6. Step 1 Public Reveal: requestClearingReveal (owner early close)
    console.log("\n[6/11] Calling requestClearingReveal (early issuer close)...");
    const reqRevealHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "requestClearingReveal",
      args: [seriesId],
    });
    await waitOk(reqRevealHash, "requestClearingReveal");
    txs.requestClearingReveal = txRecord(reqRevealHash);

    const clearingHandles = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "getClearingHandles",
      args: [seriesId],
    })) as readonly Hex[];
    assert.equal(clearingHandles.length, 17, "Expected 17 clearing handles");

    // 7. Step 2 Public Decrypt via live Zama Testnet Relayer (with 5s-90s backoff)
    console.log("\n[7/11] Calling Zama Testnet Relayer decryptPublicValues (17 aggregate handles)...");
    const publicDec = await withBackoff(
      "decryptPublicValues(clearingHandles)",
      () =>
        sdk.decryption.decryptPublicValues(
          clearingHandles as unknown as EncryptedValue[],
          { proof: true, timeout: 60_000 }
        ),
      { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
    );

    const clearNonComp = lookupClearValue(
      publicDec.clearValues as Record<string, ClearValue>,
      clearingHandles[0]
    );
    const clearBuckets = clearingHandles
      .slice(1)
      .map((h) =>
        lookupClearValue(publicDec.clearValues as Record<string, ClearValue>, h)
      );
    console.log(
      `  Cleared NonComp: ${clearNonComp.toString()}, Bucket[4]: ${clearBuckets[4].toString()}`
    );

    // 8. Step 3 Finalize Clearing on-chain (FHE.checkSignatures verification)
    console.log("\n[8/11] Calling finalizeClearing (on-chain KMS signature proof)...");
    const finHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "finalizeClearing",
      args: [seriesId, clearNonComp, clearBuckets, publicDec.decryptionProof],
    });
    await waitOk(finHash, "finalizeClearing");
    txs.finalizeClearing = txRecord(finHash);

    const results = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "getClearingResults",
      args: [seriesId],
    })) as {
      stopOutTick: number;
      highRateBps: number;
      lowRateBps: number;
      medianRateBps: number;
      allottedAtHighBps: bigint;
      pricePer100: bigint;
      discountPer100: bigint;
      investmentRateMilliPct: bigint;
      bidToCoverBps: bigint;
      clearNonCompTotal: bigint;
      clearCompTotal: bigint;
    };

    assert.equal(results.stopOutTick, 4, "stopOutTick === 4");
    assert.equal(results.highRateBps, 445, "highRateBps === 445 (4.450%)");
    assert.equal(results.allottedAtHighBps, 10_000n, "allottedAtHighBps === 100.00%");
    assert.equal(results.clearNonCompTotal, nonCompPar, "clearNonCompTotal === $100k");
    assert.equal(results.clearCompTotal, compPar, "clearCompTotal === $300k");
    console.log(
      `  Verified Clearing: stopOutTick=${results.stopOutTick}, highRate=${results.highRateBps}bps, pricePer100=${results.pricePer100}, invRate=${results.investmentRateMilliPct}`
    );

    // 9. Settle Tender & User-Decrypt Settlement Handles
    console.log("\n[9/11] Calling settleTender & user-decrypting allocation/refund...");
    const settleHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "settleTender",
      args: [seriesId],
    });
    await waitOk(settleHash, "settleTender");
    txs.settleTender = txRecord(settleHash);

    const [wonParHandle, refundHandle] = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "getUserSettlement",
      args: [seriesId, account.address],
    })) as readonly [Hex, Hex, boolean];

    const settledDec = await withBackoff(
      "decryptValues(settlement handles)",
      () =>
        sdk.decryption.decryptValues(
          [
            {
              encryptedValue: wonParHandle as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
            {
              encryptedValue: refundHandle as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
          ],
          { timeout: 60_000 }
        ),
      { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
    );
    const wonParClear = lookupClearValue(
      settledDec as Record<string, ClearValue>,
      wonParHandle
    );
    const refundClear = lookupClearValue(
      settledDec as Record<string, ClearValue>,
      refundHandle
    );
    assert.equal(wonParClear, 400_000n * USD, "wonPar === 400,000 cBOND");
    assert.ok(refundClear > 0n, "discount refund > 0");
    console.log(
      `  Decrypted Settlement: wonPar=${wonParClear.toString()} cBOND, discountRefund=${refundClear.toString()} cUSD`
    );

    // 10. Open & Repay Overnight Repo (200,000 cBOND, 1 day)
    console.log("\n[10/11] Opening & repaying Overnight Repo (200,000 cBOND, 1 day)...");
    const repoBondPar = 200_000n * USD;
    const encRepoBond = await sdk.encrypt({
      values: [{ value: repoBondPar, type: "euint64" }],
      contractAddress: deskAddress,
      userAddress: account.address,
    });
    const openRepoHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "openRepo",
      args: [
        seriesId,
        encRepoBond.encryptedValues[0] as Hex,
        encRepoBond.inputProof,
        1,
      ],
    });
    await waitOk(openRepoHash, "openRepo(200k cBOND, 1d)");
    txs.openRepo = txRecord(openRepoHash);

    const repoPos = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "getRepoPosition",
      args: [1n],
    })) as {
      purchasePrice: Hex;
      repurchasePrice: Hex;
    };

    const repoDec = await withBackoff(
      "decryptValues(repo handles)",
      () =>
        sdk.decryption.decryptValues(
          [
            {
              encryptedValue: repoPos.purchasePrice as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
            {
              encryptedValue: repoPos.repurchasePrice as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
          ],
          { timeout: 60_000 }
        ),
      { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
    );
    const purchasePriceClear = lookupClearValue(
      repoDec as Record<string, ClearValue>,
      repoPos.purchasePrice
    );
    const repurchasePriceClear = lookupClearValue(
      repoDec as Record<string, ClearValue>,
      repoPos.repurchasePrice
    );
    assert.ok(purchasePriceClear > 0n, "purchasePrice > 0");
    assert.ok(
      repurchasePriceClear > purchasePriceClear,
      "repurchasePrice > purchasePrice"
    );
    console.log(
      `  Decrypted Repo #1: purchase=${purchasePriceClear.toString()}, repurchase=${repurchasePriceClear.toString()}, interest=${(repurchasePriceClear - purchasePriceClear).toString()}`
    );

    const repayHash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "repayRepo",
      args: [1n],
    });
    await waitOk(repayHash, "repayRepo(#1)");
    txs.repayRepo = txRecord(repayHash);

    const bondBalHandleAfterRepay = (await publicClient.readContract({
      address: bond1Address,
      abi: ERC7984_MINIMAL_ABI,
      functionName: "confidentialBalanceOf",
      args: [account.address],
    })) as Hex;

    const postRepayDec = await withBackoff(
      "decryptValues(bond balance post-repay)",
      () =>
        sdk.decryption.decryptValues(
          [
            {
              encryptedValue: bondBalHandleAfterRepay as unknown as EncryptedValue,
              contractAddress: bond1Address,
            },
          ],
          { timeout: 60_000 }
        ),
      { initialDelayMs: 5_000, intervalMs: 5_000, maxWaitMs: 90_000 }
    );
    const bondBalAfterRepay = lookupClearValue(
      postRepayDec as Record<string, ClearValue>,
      bondBalHandleAfterRepay
    );
    assert.equal(bondBalAfterRepay, 400_000n * USD, "cBOND balance restored to 400,000");
    console.log(`  Verified Post-Repay cBOND balance: ${bondBalAfterRepay.toString()}`);

    // 11. Deploy Open Series #2 (CDL-13W-27B) so Stream 3 UI has a live Open offering + Finalized Series #1
    console.log("\n[11/11] Deploying live Open Series #2 (CDL-13W-27B) for Judge Demo...");
    const latest = await publicClient.getBlock();
    const s2Now = BigInt(latest.timestamp);
    const s2Close = s2Now + 30n * 86_400n;
    const s2Maturity = s2Now + 91n * 86_400n;
    const s2OfferingAmount = 1_000_000n * USD;
    const s2NonCompCap = 250_000n * USD;

    const deployBond2Hash = await walletClient.deployContract({
      abi: bondAbi,
      bytecode: loadArtifact("CedulaBond").bytecode,
      args: [
        "Cedula 13-Week Commercial Paper Note 2027B",
        "CDL-13W-27B",
        "",
        account.address,
        deskAddress,
        s2Maturity,
      ],
    });
    const bond2Receipt = await waitOk(deployBond2Hash, "deploy CedulaBond#2");
    const bond2Address = bond2Receipt.contractAddress!;
    txs.deployCedulaBondSeries2 = txRecord(deployBond2Hash);

    const createS2Hash = await walletClient.writeContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "createOffering",
      args: [
        {
          bondToken: bond2Address,
          offeringAmount: s2OfferingAmount,
          termDays: 91,
          baseRateBps: 425,
          tickStepBps: 5,
          nonCompCapPerUser: s2NonCompCap,
          openTimestamp: s2Now,
          closeTimestamp: s2Close,
          maturityTimestamp: s2Maturity,
          repoHaircutBps: 200,
          repoRateBps: 480,
          auditor: account.address,
        },
      ],
    });
    await waitOk(createS2Hash, "createOffering(#2 OPEN)");
    txs.createOfferingSeries2 = txRecord(createS2Hash);

    deployment.contracts.cedulaBondSeries2 = bond2Address;
    deployment.contractExplorerUrls.cedulaBondSeries2 = `${BSCSCAN_ADDR_BASE}${bond2Address}`;
    deployment.series2 = {
      seriesId: 2,
      name: "Cedula 13-Week Commercial Paper Note 2027B",
      symbol: "CDL-13W-27B",
      bondToken: bond2Address,
      offeringAmount: s2OfferingAmount.toString(),
      maxCompetitiveAward: ((s2OfferingAmount * 35n) / 100n).toString(),
      nonCompCapPerUser: s2NonCompCap.toString(),
      termDays: 91,
      baseRateBps: 425,
      tickStepBps: 5,
      openTimestamp: s2Now.toString(),
      closeTimestamp: s2Close.toString(),
      maturityTimestamp: s2Maturity.toString(),
      repoHaircutBps: 200,
      repoRateBps: 480,
      auditor: account.address,
      phase: "Open",
    };

    deployment.smokeTest = {
      executedAt: new Date().toISOString(),
      status: "PASSED",
      sdkPackage: "@zama-fhe/sdk@3.10.0",
      relayerUrl: cedulaBscChain.relayerUrl,
      txs,
      clearedMetricsSeries1: {
        stopOutTick: results.stopOutTick,
        highRateBps: results.highRateBps,
        lowRateBps: results.lowRateBps,
        medianRateBps: results.medianRateBps,
        allottedAtHighBps: results.allottedAtHighBps.toString(),
        discountPer100: results.discountPer100.toString(),
        pricePer100: results.pricePer100.toString(),
        investmentRateMilliPct: results.investmentRateMilliPct.toString(),
        bidToCoverBps: results.bidToCoverBps.toString(),
        clearNonCompTotal: results.clearNonCompTotal.toString(),
        clearCompTotal: results.clearCompTotal.toString(),
      },
      decryptedProofsSeries1: {
        wonPar: wonParClear.toString(),
        discountRefund: refundClear.toString(),
        repoPurchasePrice: purchasePriceClear.toString(),
        repoRepurchasePrice: repurchasePriceClear.toString(),
        repoInterest: (repurchasePriceClear - purchasePriceClear).toString(),
        bondBalanceAfterRepay: bondBalAfterRepay.toString(),
      },
    };

    writeDeploymentJson(deployment);
    console.log(`\nALL LIVE SMOKE CHECKS PASSED! Updated ${DEPLOYMENT_FILE}`);
  } finally {
    sdk.dispose();
  }
}

main().catch((err) => {
  console.error("\nSMOKE TEST ERROR:", err instanceof Error ? err.message : err);
  process.exit(1);
});
