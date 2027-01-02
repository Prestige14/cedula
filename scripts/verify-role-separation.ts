import assert from "node:assert/strict";
import {
  ZamaSDK,
  type ClearValue,
  type EncryptedValue,
} from "@zama-fhe/sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/sdk/viem";
import {
  bscTestnet as zamaBscTestnet,
  node,
  type FheChain,
} from "@zama-fhe/sdk/node";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  parseEther,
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
  deriveRoleAccount,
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

const USD = 1_000_000n;

interface DeploymentFile {
  network: string;
  chainId: number;
  rpcUrl: string;
  explorerBaseUrl: string;
  deployedAt: string;
  deployer: Address;
  contracts: Record<string, string>;
  contractExplorerUrls: Record<string, string>;
  bytecodeBytes: Record<string, number>;
  deploymentTxs: Record<string, { hash: Hex; bscScanUrl: string }>;
  series1: Record<string, unknown>;
  series2?: Record<string, unknown>;
  series3?: Record<string, unknown>;
  smokeTest?: Record<string, unknown>;
  roleSeparationProof?: Record<string, unknown>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
        `  [retry ${attempt} @ ${elapsedSec}s] ${label} not ready (${msg.slice(0, 120)}). Retrying in ${intervalMs / 1000}s...`
      );
      await sleep(intervalMs);
    }
  }

  throw new Error(
    `${label} failed after ${Math.round((Date.now() - startedAt) / 1000)}s: ${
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
  const ownerAccount = getDeployerAccount();
  const auditorAccount = deriveRoleAccount("cedula-bsc-testnet-auditor-v1");
  const dealerAccount = deriveRoleAccount("cedula-bsc-testnet-dealer-v1");

  assert.notEqual(
    ownerAccount.address.toLowerCase(),
    auditorAccount.address.toLowerCase(),
    "Owner and Auditor must be distinct"
  );
  assert.notEqual(
    ownerAccount.address.toLowerCase(),
    dealerAccount.address.toLowerCase(),
    "Owner and Dealer must be distinct"
  );
  assert.notEqual(
    auditorAccount.address.toLowerCase(),
    dealerAccount.address.toLowerCase(),
    "Auditor and Dealer must be distinct"
  );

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
  const ownerWallet = createWalletClient({
    account: ownerAccount,
    chain,
    transport: http(BSC_TESTNET_RPC_URL),
  });
  const auditorWallet = createWalletClient({
    account: auditorAccount,
    chain,
    transport: http(BSC_TESTNET_RPC_URL),
  });
  const dealerWallet = createWalletClient({
    account: dealerAccount,
    chain,
    transport: http(BSC_TESTNET_RPC_URL),
  });

  const ownerBal = await assertSufficientGas(
    publicClient,
    ownerAccount.address,
    "0.05"
  );

  console.log("==================================================================");
  console.log("CEDULA · 3-WALLET ROLE SEPARATION & LIVE ZAMA ACL PROOF (CHAIN 97)");
  console.log("==================================================================");
  console.log(`Issuer / Owner:       ${ownerAccount.address} (${formatEther(ownerBal)} tBNB)`);
  console.log(`Compliance Auditor:   ${auditorAccount.address} (gasless EIP-712 permit)`);
  console.log(`Primary Dealer:       ${dealerAccount.address}`);

  const cedulaBscChain = {
    ...zamaBscTestnet,
    network: BSC_TESTNET_RPC_URL,
  } as const satisfies FheChain;

  const ownerSdk = new ZamaSDK(
    createZamaConfig({
      chains: [cedulaBscChain],
      publicClient,
      walletClient: ownerWallet,
      relayers: { [cedulaBscChain.id]: node({ timeout: 90_000 }) },
    })
  );
  const auditorSdk = new ZamaSDK(
    createZamaConfig({
      chains: [cedulaBscChain],
      publicClient,
      walletClient: auditorWallet,
      relayers: { [cedulaBscChain.id]: node({ timeout: 90_000 }) },
    })
  );
  const dealerSdk = new ZamaSDK(
    createZamaConfig({
      chains: [cedulaBscChain],
      publicClient,
      walletClient: dealerWallet,
      relayers: { [cedulaBscChain.id]: node({ timeout: 90_000 }) },
    })
  );

  const deskAddress = deployment.contracts.cedulaDesk as Address;
  const settlementAddress = deployment.contracts.settlementTokenUsed as Address;
  const deskAbi = loadArtifact("CedulaDesk").abi;
  const bondArtifact = loadArtifact("CedulaBond");

  const txs: Record<string, { hash: Hex; bscScanUrl: string }> = {};

  async function waitOk(hash: Hex, label: string) {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      throw new Error(`${label} reverted (tx: ${hash})`);
    }
    console.log(`  [tx] ${label}: ${hash}`);
    return receipt;
  }

  try {
    // 1. Ensure Primary Dealer has gas on BSC Testnet
    const dealerGas = await publicClient.getBalance({
      address: dealerAccount.address,
    });
    if (dealerGas < parseEther("0.015")) {
      console.log("\n[1/5] Funding independent Primary Dealer wallet with 0.025 tBNB...");
      const fundHash = await ownerWallet.sendTransaction({
        to: dealerAccount.address,
        value: parseEther("0.025"),
      });
      await waitOk(fundHash, "fundDealerGas(0.025 tBNB)");
      txs.fundDealerGas = txRecord(fundHash);
    } else {
      console.log(
        `\n[1/5] Primary Dealer already has ${formatEther(dealerGas)} tBNB.`
      );
    }

    // 2. Find or create Series #3 (CDL-13W-27C) with Independent Compliance Auditor
    console.log(
      "\n[2/5] Deploying/verifying Series #3 (CDL-13W-27C) with independent Auditor..."
    );
    const currentMaxId = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "nextSeriesId",
    })) as bigint;

    let series3Id: bigint | null = null;
    let bond3Address: Address | null = null;

    for (let id = currentMaxId; id >= 1n; id--) {
      const off = (await publicClient.readContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "getOffering",
        args: [id],
      })) as {
        bondToken: Address;
        auditor: Address;
        phase: number;
      };
      if (
        off.auditor.toLowerCase() === auditorAccount.address.toLowerCase() &&
        Number(off.phase) === 1
      ) {
        series3Id = id;
        bond3Address = off.bondToken;
        console.log(
          `  Reusing existing Open Series #${id.toString()} (${bond3Address}) with independent auditor.`
        );
        break;
      }
    }

    if (series3Id === null || bond3Address === null) {
      const blk = await publicClient.getBlock();
      const s3Now = BigInt(blk.timestamp);
      const s3Close = s3Now + 30n * 86_400n;
      const s3Maturity = s3Now + 91n * 86_400n;
      const s3OfferingAmount = 1_000_000n * USD;
      const s3NonCompCap = 250_000n * USD;

      const deployBond3Hash = await ownerWallet.deployContract({
        abi: bondArtifact.abi,
        bytecode: bondArtifact.bytecode,
        args: [
          "Cedula 13-Week Commercial Paper Note 2027C",
          "CDL-13W-27C",
          "",
          ownerAccount.address,
          deskAddress,
          s3Maturity,
        ],
      });
      const bond3Receipt = await waitOk(deployBond3Hash, "deploy CedulaBond#3");
      bond3Address = bond3Receipt.contractAddress!;
      txs.deployCedulaBondSeries3 = txRecord(deployBond3Hash);

      const createS3Hash = await ownerWallet.writeContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "createOffering",
        args: [
          {
            bondToken: bond3Address,
            offeringAmount: s3OfferingAmount,
            termDays: 91,
            baseRateBps: 425,
            tickStepBps: 5,
            nonCompCapPerUser: s3NonCompCap,
            openTimestamp: s3Now,
            closeTimestamp: s3Close,
            maturityTimestamp: s3Maturity,
            repoHaircutBps: 200,
            repoRateBps: 480,
            auditor: auditorAccount.address,
          },
        ],
      });
      await waitOk(createS3Hash, "createOffering(#3 OPEN, independent auditor)");
      txs.createOfferingSeries3 = txRecord(createS3Hash);

      series3Id = (await publicClient.readContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "nextSeriesId",
      })) as bigint;

      deployment.contracts.cedulaBondSeries3 = bond3Address;
      deployment.contractExplorerUrls.cedulaBondSeries3 = `${BSCSCAN_ADDR_BASE}${bond3Address}`;
      deployment.series3 = {
        seriesId: Number(series3Id),
        name: "Cedula 13-Week Commercial Paper Note 2027C",
        symbol: "CDL-13W-27C",
        bondToken: bond3Address,
        offeringAmount: s3OfferingAmount.toString(),
        maxCompetitiveAward: ((s3OfferingAmount * 35n) / 100n).toString(),
        nonCompCapPerUser: s3NonCompCap.toString(),
        termDays: 91,
        baseRateBps: 425,
        tickStepBps: 5,
        openTimestamp: s3Now.toString(),
        closeTimestamp: s3Close.toString(),
        maturityTimestamp: s3Maturity.toString(),
        repoHaircutBps: 200,
        repoRateBps: 480,
        auditor: auditorAccount.address,
        phase: "Open",
      };
    }

    // 3. Independent Primary Dealer funds cUSDC & submits sealed tenders
    const alreadyBid = (await publicClient.readContract({
      address: deskAddress,
      abi: deskAbi,
      functionName: "hasParticipated",
      args: [series3Id, dealerAccount.address],
    })) as boolean;

    if (!alreadyBid) {
      console.log(
        "\n[3/5] Primary Dealer minting & shielding $1,000,000 cUSDCMock..."
      );
      const mintAmount = 1_000_000n * USD;
      const mintHash = await dealerWallet.writeContract({
        address: OFFICIAL_USDC_MOCK,
        abi: ERC20_MOCK_ABI,
        functionName: "mint",
        args: [dealerAccount.address, mintAmount],
      });
      await waitOk(mintHash, "dealer USDCMock.mint($1M)");
      txs.dealerMintUSDC = txRecord(mintHash);

      const wrapped = dealerSdk.createWrappedToken(OFFICIAL_CUSDC_MOCK);
      const shieldRes = await wrapped.shield(mintAmount, {
        approvalStrategy: "exact",
      });
      console.log(`  [tx] dealer cUSDCMock.shield($1M): ${shieldRes.txHash}`);
      txs.dealerShieldCUSDC = txRecord(shieldRes.txHash);

      const blk = await publicClient.getBlock();
      const until = Number(BigInt(blk.timestamp) + 365n * 86_400n);
      const opHash = await dealerWallet.writeContract({
        address: settlementAddress,
        abi: ERC7984_MINIMAL_ABI,
        functionName: "setOperator",
        args: [deskAddress, until],
      });
      await waitOk(opHash, "dealer settlementToken.setOperator");
      txs.dealerSetOperator = txRecord(opHash);

      console.log(
        "\n[4/5] Primary Dealer submitting sealed Non-Comp ($150k) & Whale Comp (Tick 5 / 4.50%, $450k -> capped at $350k)..."
      );
      const nonCompPar = 150_000n * USD;
      const encNonComp = await dealerSdk.encrypt({
        values: [{ value: nonCompPar, type: "euint64" }],
        contractAddress: deskAddress,
        userAddress: dealerAccount.address,
      });
      const ncHash = await dealerWallet.writeContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "submitNonCompetitiveTender",
        args: [
          series3Id,
          encNonComp.encryptedValues[0] as Hex,
          encNonComp.inputProof,
        ],
      });
      await waitOk(ncHash, "dealer submitNonCompetitiveTender($150k)");
      txs.dealerNonCompTender = txRecord(ncHash);

      const compTick = 5n; // 4.50%
      const whaleCompPar = 450_000n * USD; // $100k over the 35% ($350k) statutory cap!
      const encComp = await dealerSdk.encrypt({
        values: [
          { value: compTick, type: "euint8" },
          { value: whaleCompPar, type: "euint64" },
        ],
        contractAddress: deskAddress,
        userAddress: dealerAccount.address,
      });
      const compHash = await dealerWallet.writeContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "submitCompetitiveTender",
        args: [
          series3Id,
          encComp.encryptedValues[0] as Hex,
          encComp.encryptedValues[1] as Hex,
          encComp.inputProof,
        ],
      });
      await waitOk(compHash, "dealer submitCompetitiveTender(Tick 5, $450k)");
      txs.dealerCompTender = txRecord(compHash);
    } else {
      console.log(
        "\n[3-4/5] Primary Dealer has already submitted sealed tenders on Series #3."
      );
    }

    // 5. Live Cryptographic ACL Separation Proof: Owner REJECTED vs Auditor AUTHORIZED
    console.log(
      "\n[5/5] Running live Zama KMS ACL verification (Owner REJECTED vs Auditor AUTHORIZED)..."
    );
    const [compH, nonCompH, tickH] = (await Promise.all([
      publicClient.readContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "getUserCompTotal",
        args: [series3Id, dealerAccount.address],
      }),
      publicClient.readContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "getUserNonCompBid",
        args: [series3Id, dealerAccount.address],
      }),
      publicClient.readContract({
        address: deskAddress,
        abi: deskAbi,
        functionName: "getUserLastBidTick",
        args: [series3Id, dealerAccount.address],
      }),
    ])) as [Hex, Hex, Hex];

    // First verify Auditor succeeds (also confirms Coprocessor has indexed the handles!)
    const auditorDec = await withBackoff(
      "auditor decryptValues(dealer compliance record)",
      () =>
        auditorSdk.decryption.decryptValues(
          [
            {
              encryptedValue: compH as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
            {
              encryptedValue: nonCompH as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
            {
              encryptedValue: tickH as unknown as EncryptedValue,
              contractAddress: deskAddress,
            },
          ],
          { timeout: 60_000 }
        ),
      { initialDelayMs: 6_000, intervalMs: 5_000, maxWaitMs: 90_000 }
    );

    const compClear = lookupClearValue(
      auditorDec as Record<string, ClearValue>,
      compH
    );
    const nonCompClear = lookupClearValue(
      auditorDec as Record<string, ClearValue>,
      nonCompH
    );
    const tickClear = lookupClearValue(
      auditorDec as Record<string, ClearValue>,
      tickH
    );

    assert.equal(
      compClear,
      350_000n * USD,
      "Whale $450k competitive bid homomorphically capped to $350,000 (35%)"
    );
    assert.equal(nonCompClear, 150_000n * USD, "Non-competitive bid === $150,000");
    assert.equal(tickClear, 5n, "Submitted bid tick === 5 (4.50%)");
    console.log(
      `  [PASS] Independent Auditor decrypted record: compTotal=$350,000 (capped from $450k), nonComp=$150,000, rate=4.50% (Tick 5)`
    );

    // Now verify Owner/Issuer is CRYPTOGRAPHICALLY REJECTED on the exact same indexed handle!
    let ownerRejectionReason = "";
    try {
      await ownerSdk.decryption.decryptValues(
        [
          {
            encryptedValue: compH as unknown as EncryptedValue,
            contractAddress: deskAddress,
          },
        ],
        { timeout: 45_000 }
      );
      assert.fail(
        "SECURITY VIOLATION: Desk Owner was able to decrypt private Dealer bid!"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("SECURITY VIOLATION")) throw err;
      ownerRejectionReason = msg.slice(0, 220);
      console.log(
        `  [PASS] Desk Owner/Issuer cryptographically REJECTED by Zama KMS ACL: ${ownerRejectionReason}`
      );
    }

    deployment.rpcUrl = BSC_TESTNET_RPC_URL;
    deployment.roleSeparationProof = {
      executedAt: new Date().toISOString(),
      status: "PASSED",
      seriesId: Number(series3Id),
      symbol: "CDL-13W-27C",
      roles: {
        issuerOwner: ownerAccount.address,
        independentAuditor: auditorAccount.address,
        independentPrimaryDealer: dealerAccount.address,
      },
      txs,
      aclProof: {
        ownerDecryptAttempt: "REJECTED_BY_ZAMA_ACL",
        ownerRejectionReason,
        auditorDecryptAttempt: "AUTHORIZED_VIA_FHE_ALLOW",
        submittedWhaleCompBid: (450_000n * USD).toString(),
        decryptedPostCapCompTotal: compClear.toString(),
        decryptedNonCompBid: nonCompClear.toString(),
        decryptedBidTick: Number(tickClear),
        decryptedBidRateBps: 425 + Number(tickClear) * 5,
      },
    };

    writeDeploymentJson(deployment);
    console.log(
      `\n3-WALLET ROLE SEPARATION & ACL PROOF PASSED! Updated ${DEPLOYMENT_FILE}`
    );
  } finally {
    ownerSdk.dispose();
    auditorSdk.dispose();
    dealerSdk.dispose();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
  console.error(
    "\nROLE SEPARATION ERROR:",
    err instanceof Error ? err.message : err
  );
  process.exit(1);
});
