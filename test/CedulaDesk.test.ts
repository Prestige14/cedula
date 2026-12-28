import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { type Hex } from "viem";

const USD = 1_000_000n; // 6 decimals: 1_000_000 = $1.000000

function fmtUsd(amount: bigint): string {
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const whole = abs / USD;
  const frac = (abs % USD).toString().padStart(6, "0");
  return `${neg ? "-" : ""}$${whole.toLocaleString("en-US")}.${frac}`;
}

function fmtBpsPct(bps: number | bigint, decimals = 3): string {
  const val = Number(bps) / 100;
  return `${val.toFixed(decimals)}%`;
}

describe("Cedula Stream 1 — Gate 1 Mathematical, Security, ACL & HCU Verification", () => {
  async function deployFixture() {
    const conn = await network.create();
    const { viem, fhevm, networkHelpers } = conn;
    const publicClient = await viem.getPublicClient();
    const wallets = await viem.getWalletClients();

    const [
      issuer,
      auditor,
      fundA,
      dealerB,
      whaleC,
      dealerD,
      dealerE,
      hedgeF,
      zeroBalG,
      splitWhaleH,
      badTickI,
      rivalJ,
      repoLender,
    ] = wallets;

    const latestBlock = await publicClient.getBlock();
    const now = BigInt(latestBlock.timestamp);
    const openTimestamp = now;
    const closeTimestamp = now + 3600n; // 1 hour bidding window
    const maturityTimestamp = closeTimestamp + 91n * 86400n; // 91-day 13-week bill

    const cUSD = await viem.deployContract("CedulaUSD", [issuer.account.address]);
    const desk = await viem.deployContract("CedulaDesk", [
      cUSD.address,
      issuer.account.address,
    ]);
    const bond = await viem.deployContract("CedulaBond", [
      "Cedula 13-Week Discount Note 2027A",
      "CDL-13W-27A",
      "",
      issuer.account.address,
      desk.address,
      maturityTimestamp,
    ]);

    await desk.write.createOffering(
      [
        {
          bondToken: bond.address,
          offeringAmount: 10_000_000n * USD, // $10,000,000
          termDays: 91,
          baseRateBps: 425, // 4.25%
          tickStepBps: 5, // 5 bps -> ticks 0..15 cover 4.25%..5.00%
          nonCompCapPerUser: 1_000_000n * USD, // $1,000,000
          openTimestamp,
          closeTimestamp,
          maturityTimestamp,
          repoHaircutBps: 200, // 2.00%
          repoRateBps: 480, // 4.80% Actual/360
          auditor: auditor.account.address,
        },
      ],
      { account: issuer.account }
    );

    const operatorUntil = Number(maturityTimestamp + 365n * 86400n);

    // Helper: mint cUSD and authorize desk operator on both cUSD & cBOND
    async function fundAndAuthorize(
      wallet: (typeof wallets)[number],
      amount: bigint
    ) {
      if (amount > 0n) {
        const hash = await cUSD.write.faucetMint(
          [wallet.account.address, amount],
          { account: issuer.account }
        );
        await publicClient.waitForTransactionReceipt({ hash });
      }
      const h1 = await cUSD.write.setOperator([desk.address, operatorUntil], {
        account: wallet.account,
      });
      await publicClient.waitForTransactionReceipt({ hash: h1 });
      const h2 = await bond.write.setOperator([desk.address, operatorUntil], {
        account: wallet.account,
      });
      await publicClient.waitForTransactionReceipt({ hash: h2 });
    }

    async function decryptBal(
      token: { read: { confidentialBalanceOf: (args: readonly [`0x${string}`]) => Promise<`0x${string}`> }; address: `0x${string}` },
      wallet: (typeof wallets)[number]
    ): Promise<bigint> {
      const handle = await token.read.confidentialBalanceOf([
        wallet.account.address,
      ]);
      if (handle === "0x0000000000000000000000000000000000000000000000000000000000000000") {
        return 0n;
      }
      return fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress: token.address,
        userAddress: wallet.account.address,
      });
    }

    async function submitNonComp(
      wallet: (typeof wallets)[number],
      seriesId: bigint,
      parAmount: bigint
    ) {
      const enc = await fhevm.helpers.encryptUint64({
        value: parAmount,
        contractAddress: desk.address,
        userAddress: wallet.account.address,
      });
      const txHash = await desk.write.submitNonCompetitiveTender(
        [seriesId, enc.externalEuint64, enc.inputProof],
        { account: wallet.account }
      );
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
      });
      return { txHash, receipt };
    }

    async function submitComp(
      wallet: (typeof wallets)[number],
      seriesId: bigint,
      tick: number,
      parAmount: bigint
    ) {
      const { encryptedValues, inputProof } =
        await fhevm.client.encryptValues({
          values: [
            { type: "euint8", value: tick },
            { type: "euint64", value: parAmount },
          ],
          contractAddress: desk.address,
          userAddress: wallet.account.address,
        });
      const txHash = await desk.write.submitCompetitiveTender(
        [seriesId, encryptedValues[0], encryptedValues[1], inputProof],
        { account: wallet.account }
      );
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash,
      });
      return { txHash, receipt };
    }

    async function runClearing(seriesId: bigint) {
      const reqTx = await desk.write.requestClearingReveal([seriesId], {
        account: issuer.account,
      });
      const reqReceipt = await publicClient.waitForTransactionReceipt({
        hash: reqTx,
      });
      const handles = await desk.read.getClearingHandles([seriesId]);
      const { clearValues, checkSignaturesArgs } =
        await fhevm.client.decryptPublicValuesWithSignatures({
          encryptedValues: [...handles],
        });
      const clearNonComp = BigInt(clearValues[0].value as bigint | number);
      const clearBuckets = clearValues
        .slice(1)
        .map((v) => BigInt(v.value as bigint | number)) as [
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
        bigint, bigint, bigint, bigint,
      ];
      const finTx = await desk.write.finalizeClearing(
        [
          seriesId,
          clearNonComp,
          clearBuckets,
          checkSignaturesArgs.decryptionProof,
        ],
        { account: issuer.account }
      );
      const finReceipt = await publicClient.waitForTransactionReceipt({
        hash: finTx,
      });
      return {
        reqTx,
        reqReceipt,
        finTx,
        finReceipt,
        handles,
        clearNonComp,
        clearBuckets,
        decryptionProof: checkSignaturesArgs.decryptionProof,
      };
    }

    return {
      conn,
      viem,
      fhevm,
      networkHelpers,
      publicClient,
      cUSD,
      desk,
      bond,
      issuer,
      auditor,
      fundA,
      dealerB,
      whaleC,
      dealerD,
      dealerE,
      hedgeF,
      zeroBalG,
      splitWhaleH,
      badTickI,
      rivalJ,
      repoLender,
      openTimestamp,
      closeTimestamp,
      maturityTimestamp,
      fundAndAuthorize,
      decryptBal,
      submitNonComp,
      submitComp,
      runClearing,
    };
  }

  it("1. Golden Numerical Test Vector (31 CFR Part 356 + 35% Cap + GMRA Overnight Repo) & HCU Budget Table", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    // Fund repo liquidity pool ($5M)
    await fx.fundAndAuthorize(fx.repoLender, 5_000_000n * USD);
    const poolTx = await fx.desk.write.fundRepoPoolClear([5_000_000n * USD], {
      account: fx.repoLender.account,
    });
    await fx.publicClient.waitForTransactionReceipt({ hash: poolTx });

    // Fund all 6 Golden Vector participants with exact starting balances
    await fx.fundAndAuthorize(fx.fundA, 1_000_000n * USD);
    await fx.fundAndAuthorize(fx.dealerB, 3_000_000n * USD);
    await fx.fundAndAuthorize(fx.whaleC, 5_000_000n * USD);
    await fx.fundAndAuthorize(fx.dealerD, 2_000_000n * USD);
    await fx.fundAndAuthorize(fx.dealerE, 2_000_000n * USD);
    await fx.fundAndAuthorize(fx.hedgeF, 3_000_000n * USD);

    const hcuRows: Array<{ fn: string; globalHCU: number; maxDepth: number }> = [];
    async function recordHcu(fn: string, txHash: Hex) {
      const info = await fx.fhevm.computeTransactionHCU(txHash);
      hcuRows.push({
        fn,
        globalHCU: info.globalHCU,
        maxDepth: info.maxHCUDepth,
      });
      return info;
    }

    // 1. Fund A (Non-Competitive): $1,000,000
    const txA = await fx.submitNonComp(fx.fundA, seriesId, 1_000_000n * USD);
    const hcuNonComp = await recordHcu("submitNonCompetitiveTender", txA.txHash);

    // 2. Dealer B (Competitive @ Tick 2 = 4.35%): $3,000,000
    const txB = await fx.submitComp(fx.dealerB, seriesId, 2, 3_000_000n * USD);
    const hcuComp = await recordHcu("submitCompetitiveTender", txB.txHash);

    // 3. Whale Dealer C (Competitive @ Tick 4 = 4.45%): attempts $5,000,000 (50%) -> capped at $3,500,000 (35%)
    const txC = await fx.submitComp(fx.whaleC, seriesId, 4, 5_000_000n * USD);
    await recordHcu("submitCompetitiveTender (whale cap)", txC.txHash);

    // Assert Whale C immediately received $1,500,000 excess refund in cUSD at bid time
    const whaleMidBal = await fx.decryptBal(fx.cUSD, fx.whaleC);
    assert.equal(whaleMidBal, 1_500_000n * USD, "Whale C must receive $1.5M excess refund immediately at bid time");

    // 4. Dealer D (Competitive @ Tick 6 = 4.55%): $2,000,000
    await fx.submitComp(fx.dealerD, seriesId, 6, 2_000_000n * USD);
    // 5. Dealer E (Competitive @ Tick 6 = 4.55%): $2,000,000
    await fx.submitComp(fx.dealerE, seriesId, 6, 2_000_000n * USD);
    // 6. Hedge Fund F (Competitive @ Tick 10 = 4.75%): $3,000,000
    await fx.submitComp(fx.hedgeF, seriesId, 10, 3_000_000n * USD);

    // Advance time past closeTimestamp
    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);

    // 3-Step Public Clearing Reveal
    const clearing = await fx.runClearing(seriesId);
    await recordHcu("requestClearingReveal", clearing.reqTx);
    await recordHcu("finalizeClearing", clearing.finTx);

    const res = await fx.desk.read.getClearingResults([seriesId]);

    // Exact Golden Vector assertions on clearing metrics
    assert.equal(res.stopOutTick, 6, "stopOutTick");
    assert.equal(res.highRateBps, 455, "highRateBps (4.550%)");
    assert.equal(res.lowRateBps, 435, "lowRateBps (4.350%)");
    assert.equal(res.medianRateBps, 445, "medianRateBps (4.450%)");
    assert.equal(res.allottedAtHighBps, 6250n, "allottedAtHighBps (62.50%)");
    assert.equal(res.nonCompProrationBps, 10_000n, "nonCompProrationBps (100.00%)");
    assert.equal(res.discountPer100, 1_150_138n, "discountPer100 ($1.150138)");
    assert.equal(res.pricePer100, 98_849_862n, "pricePer100 ($98.849862)");
    assert.equal(res.investmentRateMilliPct, 4667n, "investmentRateMilliPct (4.667%)");
    assert.equal(res.bidToCoverBps, 14_500n, "bidToCoverBps (1.45x)");
    assert.equal(res.clearNonCompTotal, 1_000_000n * USD, "clearNonCompTotal ($1M)");
    assert.equal(res.clearCompTotal, 13_500_000n * USD, "clearCompTotal ($13.5M)");
    assert.equal(res.acceptedNonComp, 1_000_000n * USD, "acceptedNonComp ($1M)");
    assert.equal(res.acceptedComp, 9_000_000n * USD, "acceptedComp ($9M)");
    assert.equal(res.clearBuckets[2], 3_000_000n * USD, "Bucket 2 ($3M)");
    assert.equal(res.clearBuckets[4], 3_500_000n * USD, "Bucket 4 ($3.5M capped)");
    assert.equal(res.clearBuckets[6], 4_000_000n * USD, "Bucket 6 ($4M)");
    assert.equal(res.clearBuckets[10], 3_000_000n * USD, "Bucket 10 ($3M)");

    // Settle all 6 participants
    const settleA = await fx.desk.write.settleTender([seriesId], { account: fx.fundA.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleA });
    const settleB = await fx.desk.write.settleTender([seriesId], { account: fx.dealerB.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleB });
    await recordHcu("settleTender (Dealer B)", settleB);
    const settleC = await fx.desk.write.settleTender([seriesId], { account: fx.whaleC.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleC });
    const settleD = await fx.desk.write.settleTender([seriesId], { account: fx.dealerD.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleD });
    await recordHcu("settleTender (Dealer D prorated)", settleD);
    const settleE = await fx.desk.write.settleTender([seriesId], { account: fx.dealerE.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleE });
    const settleF = await fx.desk.write.settleTender([seriesId], { account: fx.hedgeF.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleF });

    // Assert exact individual cBOND & cUSD balances (0 base-unit discrepancy!)
    const expectedSettlements = [
      { label: "Fund A (Non-Comp)", w: fx.fundA, bond: 1_000_000_000_000n, usd: 11_501_380_000n },
      { label: "Dealer B (Tick 2)", w: fx.dealerB, bond: 3_000_000_000_000n, usd: 34_504_140_000n },
      // Whale C has $1.5M bid-time excess refund + $40,254.83 settlement discount refund
      { label: "Whale C (Tick 4, 35% cap)", w: fx.whaleC, bond: 3_500_000_000_000n, usd: 1_540_254_830_000n },
      { label: "Dealer D (Tick 6, 62.50%)", w: fx.dealerD, bond: 1_250_000_000_000n, usd: 764_376_725_000n },
      { label: "Dealer E (Tick 6, 62.50%)", w: fx.dealerE, bond: 1_250_000_000_000n, usd: 764_376_725_000n },
      { label: "Hedge Fund F (Tick 10, lost)", w: fx.hedgeF, bond: 0n, usd: 3_000_000_000_000n },
    ];

    const settledRows: Array<{ label: string; bond: bigint; refund: bigint }> = [];
    for (const row of expectedSettlements) {
      const actualBond = await fx.decryptBal(fx.bond, row.w);
      const actualUsd = await fx.decryptBal(fx.cUSD, row.w);
      const [, refundHandle, settled] = await fx.desk.read.getUserSettlement([seriesId, row.w.account.address]);
      const actualRefund = await fx.fhevm.helpers.decryptUint64({
        euint64: refundHandle,
        contractAddress: fx.desk.address,
        userAddress: row.w.account.address,
      });
      assert.equal(settled, true, `${row.label} settled flag`);
      assert.equal(actualBond, row.bond, `${row.label} cBOND`);
      assert.equal(actualUsd, row.usd, `${row.label} cUSD total`);
      settledRows.push({ label: row.label, bond: actualBond, refund: actualRefund });
    }
    // Check Whale C settlement discount refund specifically (separate from bid-time $1.5M excess)
    assert.equal(settledRows[2].refund, 40_254_830_000n, "Whale C settlement discount refund");

    // GMRA Overnight Repo on Dealer B's 3,000,000 cBOND (2.00% haircut, 4.80% repo rate, 1 day)
    const dealerBUsdBeforeRepo = await fx.decryptBal(fx.cUSD, fx.dealerB);
    const encBond = await fx.fhevm.helpers.encryptUint64({
      value: 3_000_000_000_000n,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    const openRepoTx = await fx.desk.write.openRepo(
      [seriesId, encBond.externalEuint64, encBond.inputProof, 1],
      { account: fx.dealerB.account }
    );
    const openRepoReceipt = await fx.publicClient.waitForTransactionReceipt({ hash: openRepoTx });
    await recordHcu("openRepo (1d overnight)", openRepoTx);

    const repoId = 1n;
    const pos = await fx.desk.read.getRepoPosition([repoId]);
    const purchasePrice = await fx.fhevm.helpers.decryptUint64({
      euint64: pos.purchasePrice,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    const repurchasePrice = await fx.fhevm.helpers.decryptUint64({
      euint64: pos.repurchasePrice,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });

    assert.equal(purchasePrice, 2_906_185_942_800n, "Repo purchasePrice ($2,906,185.942800)");
    assert.equal(repurchasePrice, 2_906_573_434_259n, "Repo repurchasePrice ($2,906,573.434259)");
    assert.equal(repurchasePrice - purchasePrice, 387_491_459n, "Overnight interest ($387.491459)");

    const dealerBUsdAfterOpen = await fx.decryptBal(fx.cUSD, fx.dealerB);
    assert.equal(dealerBUsdAfterOpen - dealerBUsdBeforeRepo, 2_906_185_942_800n, "Dealer B received exact repo cash");
    assert.equal(await fx.decryptBal(fx.bond, fx.dealerB), 0n, "Dealer B cBOND pledged in desk escrow");

    // Repay overnight repo
    const repayTx = await fx.desk.write.repayRepo([repoId], { account: fx.dealerB.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: repayTx });
    await recordHcu("repayRepo", repayTx);

    assert.equal(await fx.decryptBal(fx.bond, fx.dealerB), 3_000_000_000_000n, "Dealer B cBOND returned on repay");
    const dealerBUsdAfterRepay = await fx.decryptBal(fx.cUSD, fx.dealerB);
    assert.equal(
      dealerBUsdBeforeRepo - dealerBUsdAfterRepay,
      387_491_459n,
      "Net cost to Dealer B equals exact $387.491459 overnight repo interest"
    );

    // Verify all HCU limits
    assert.ok(hcuComp.globalHCU < 12_000_000, `submitCompetitiveTender globalHCU ${hcuComp.globalHCU} >= 12M`);
    assert.ok(hcuComp.maxHCUDepth < 2_000_000, `submitCompetitiveTender maxDepth ${hcuComp.maxHCUDepth} >= 2M`);
    assert.ok(hcuNonComp.globalHCU < 20_000_000, "nonComp globalHCU < 20M");
    for (const r of hcuRows) {
      assert.ok(r.globalHCU < 20_000_000, `${r.fn} globalHCU ${r.globalHCU} >= 20M`);
      assert.ok(r.maxDepth < 5_000_000, `${r.fn} maxDepth ${r.maxDepth} >= 5M`);
    }

    // Print Official US Treasury Results & Golden Vector Reconciliation Table
    console.log("\n==========================================================================");
    console.log("CEDULA FIXED-INCOME ISSUANCE DESK · GATE 1 GOLDEN VECTOR RECONCILIATION");
    console.log("OFFICIAL SINGLE-PRICE AUCTION RESULTS (31 CFR PART 356 · KMS VERIFIED)");
    console.log("--------------------------------------------------------------------------");
    console.log(`HIGH RATE (STOP-OUT):   ${fmtBpsPct(res.highRateBps, 3)}          PRICE PER $100:   ${(Number(res.pricePer100) / 1e6).toFixed(6)}`);
    console.log(`ALLOTTED AT HIGH:       ${fmtBpsPct(res.allottedAtHighBps, 2)}         INVESTMENT RATE:  ${(Number(res.investmentRateMilliPct) / 1000).toFixed(3)}%`);
    console.log(`MEDIAN RATE:            ${fmtBpsPct(res.medianRateBps, 3)}          LOW RATE:         ${fmtBpsPct(res.lowRateBps, 3)}`);
    console.log(`BID-TO-COVER RATIO:     ${(Number(res.bidToCoverBps) / 10000).toFixed(2)}x           DISCOUNT / $100:  $${(Number(res.discountPer100) / 1e6).toFixed(6)}`);
    console.log(`NON-COMP TENDERED/ACC:  ${fmtUsd(res.clearNonCompTotal)} / ${fmtUsd(res.acceptedNonComp)}`);
    console.log(`COMP TENDERED/ACCEPTED: ${fmtUsd(res.clearCompTotal)} / ${fmtUsd(res.acceptedComp)}`);
    console.log("--------------------------------------------------------------------------");
    console.log("PARTICIPANT SETTLEMENTS (0 BASE-UNIT DISCREPANCY):");
    for (const r of settledRows) {
      console.log(`  ${r.label.padEnd(28)} cBOND: ${fmtUsd(r.bond).padStart(14)} | Settlement Refund: ${fmtUsd(r.refund).padStart(14)}`);
    }
    console.log("--------------------------------------------------------------------------");
    console.log("GMRA OVERNIGHT REPO (DEALER B, 3M cBOND, 2.00% HAIRCUT, 4.80% ACT/360, 1d):");
    console.log(`  Purchase Price:       ${fmtUsd(purchasePrice)} (${purchasePrice})`);
    console.log(`  Repo Interest:        ${fmtUsd(repurchasePrice - purchasePrice)} (${repurchasePrice - purchasePrice})`);
    console.log(`  Repurchase Price:     ${fmtUsd(repurchasePrice)} (${repurchasePrice})`);
    console.log(`  openRepo tx:          ${openRepoReceipt.transactionHash}`);
    console.log("--------------------------------------------------------------------------");
    console.log("HCU BUDGET AUDIT (BSC TESTNET LIMITS: 20,000,000 TX / 5,000,000 DEPTH):");
    for (const r of hcuRows) {
      console.log(
        `  ${r.fn.padEnd(36)} Global: ${r.globalHCU.toLocaleString("en-US").padStart(10)} | MaxDepth: ${r.maxDepth.toLocaleString("en-US").padStart(9)}`
      );
    }
    console.log("==========================================================================\n");
  });

  it("2. Zero-balance bid exploit is silently blocked (credits 0 bid, 0 cBOND, 0 refund)", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    await fx.fundAndAuthorize(fx.zeroBalG, 0n); // $0 balance, valid operator
    await fx.fundAndAuthorize(fx.dealerB, 1_000_000n * USD);

    await fx.submitComp(fx.zeroBalG, seriesId, 0, 5_000_000n * USD);
    await fx.submitNonComp(fx.zeroBalG, seriesId, 1_000_000n * USD);
    await fx.submitComp(fx.dealerB, seriesId, 2, 1_000_000n * USD);

    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);
    const clearing = await fx.runClearing(seriesId);

    assert.equal(clearing.clearNonComp, 0n, "Zero-balance non-comp must credit 0");
    assert.equal(clearing.clearBuckets[0], 0n, "Zero-balance comp tick 0 must credit 0");
    assert.equal(clearing.clearBuckets[2], 1_000_000n * USD, "Funded bidder B untouched");

    const settleG = await fx.desk.write.settleTender([seriesId], { account: fx.zeroBalG.account });
    await fx.publicClient.waitForTransactionReceipt({ hash: settleG });
    assert.equal(await fx.decryptBal(fx.bond, fx.zeroBalG), 0n, "Zero-balance bidder receives 0 cBOND");
    assert.equal(await fx.decryptBal(fx.cUSD, fx.zeroBalG), 0n, "Zero-balance bidder receives 0 cUSD");
  });

  it("3. Homomorphic 35% cap across multi-tx split whale tenders & out-of-range tick rejection", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    await fx.fundAndAuthorize(fx.splitWhaleH, 5_000_000n * USD);
    await fx.fundAndAuthorize(fx.badTickI, 2_000_000n * USD);

    // Split whale: $2.5M + $2.5M at tick 3 -> silently capped at $3.5M ($1.5M refunded on 2nd tx)
    await fx.submitComp(fx.splitWhaleH, seriesId, 3, 2_500_000n * USD);
    assert.equal(await fx.decryptBal(fx.cUSD, fx.splitWhaleH), 2_500_000n * USD);

    await fx.submitComp(fx.splitWhaleH, seriesId, 3, 2_500_000n * USD);
    assert.equal(
      await fx.decryptBal(fx.cUSD, fx.splitWhaleH),
      1_500_000n * USD,
      "2nd split tx must refund $1.5M excess above cumulative 35% cap"
    );

    // Out-of-range tick (tick = 22 >= 16) -> 0 demand added and 100% cUSD refunded immediately
    await fx.submitComp(fx.badTickI, seriesId, 22, 2_000_000n * USD);
    assert.equal(
      await fx.decryptBal(fx.cUSD, fx.badTickI),
      2_000_000n * USD,
      "Invalid tick (>= 16) must refund 100% cUSD immediately"
    );

    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);
    const clearing = await fx.runClearing(seriesId);
    assert.equal(clearing.clearBuckets[3], 3_500_000n * USD, "Split whale capped at $3.5M");
    const sumBuckets = clearing.clearBuckets.reduce((a, b) => a + b, 0n);
    assert.equal(sumBuckets, 3_500_000n * USD, "Invalid tick must add 0 to all buckets");
  });

  it("4. ACL selective disclosure: rival dealer blocked, designated compliance auditor authorized", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    await fx.fundAndAuthorize(fx.repoLender, 5_000_000n * USD);
    await fx.desk.write.fundRepoPoolClear([5_000_000n * USD], { account: fx.repoLender.account });

    await fx.fundAndAuthorize(fx.dealerB, 3_000_000n * USD);
    await fx.fundAndAuthorize(fx.rivalJ, 1_000_000n * USD);

    await fx.submitComp(fx.dealerB, seriesId, 5, 3_000_000n * USD);

    const compHandle = await fx.desk.read.getUserCompTotal([seriesId, fx.dealerB.account.address]);
    const tickHandle = await fx.desk.read.getUserLastBidTick([seriesId, fx.dealerB.account.address]);
    const bucketHandle = await fx.desk.read.getUserBucketBid([seriesId, fx.dealerB.account.address, 5]);

    // Rival MUST fail ACL check on Dealer B's handles
    await assert.rejects(
      fx.fhevm.helpers.decryptUint64({
        euint64: compHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.rivalJ.account.address,
      }),
      "Rival cannot decrypt Dealer B comp total"
    );
    await assert.rejects(
      fx.fhevm.helpers.decryptUint8({
        euint8: tickHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.rivalJ.account.address,
      }),
      "Rival cannot decrypt Dealer B bid tick"
    );
    await assert.rejects(
      fx.fhevm.helpers.decryptUint64({
        euint64: bucketHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.rivalJ.account.address,
      }),
      "Rival cannot decrypt Dealer B bucket bid"
    );

    // Designated Compliance Auditor MUST succeed
    assert.equal(
      await fx.fhevm.helpers.decryptUint64({
        euint64: compHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.auditor.account.address,
      }),
      3_000_000n * USD,
      "Auditor decrypts Dealer B comp total"
    );
    assert.equal(
      await fx.fhevm.helpers.decryptUint8({
        euint8: tickHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.auditor.account.address,
      }),
      5,
      "Auditor decrypts Dealer B bid tick"
    );
    assert.equal(
      await fx.fhevm.helpers.decryptUint64({
        euint64: bucketHandle,
        contractAddress: fx.desk.address,
        userAddress: fx.auditor.account.address,
      }),
      3_000_000n * USD,
      "Auditor decrypts Dealer B bucket bid"
    );

    // Close, finalize, settle, open repo -> verify rival blocked on cBOND balance & repo repurchasePrice
    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);
    await fx.runClearing(seriesId);
    await fx.desk.write.settleTender([seriesId], { account: fx.dealerB.account });

    const dealerBBondHandle = await fx.bond.read.confidentialBalanceOf([fx.dealerB.account.address]);
    await assert.rejects(
      fx.fhevm.helpers.decryptUint64({
        euint64: dealerBBondHandle,
        contractAddress: fx.bond.address,
        userAddress: fx.rivalJ.account.address,
      }),
      "Rival cannot decrypt Dealer B cBOND balance"
    );

    const encBond = await fx.fhevm.helpers.encryptUint64({
      value: 1_000_000n * USD,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    await fx.desk.write.openRepo([seriesId, encBond.externalEuint64, encBond.inputProof, 1], {
      account: fx.dealerB.account,
    });
    const pos = await fx.desk.read.getRepoPosition([1n]);

    await assert.rejects(
      fx.fhevm.helpers.decryptUint64({
        euint64: pos.repurchasePrice,
        contractAddress: fx.desk.address,
        userAddress: fx.rivalJ.account.address,
      }),
      "Rival cannot decrypt Dealer B repo repurchasePrice"
    );
    const auditorRepoPrice = await fx.fhevm.helpers.decryptUint64({
      euint64: pos.repurchasePrice,
      contractAddress: fx.desk.address,
      userAddress: fx.auditor.account.address,
    });
    assert.ok(auditorRepoPrice > 0n, "Auditor can decrypt Dealer B repo repurchasePrice");
  });

  it("5. KMS signature tamper, finalizeClearing replay, double settle, and early non-owner reveal revert", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    await fx.fundAndAuthorize(fx.dealerB, 2_000_000n * USD);
    await fx.submitComp(fx.dealerB, seriesId, 4, 2_000_000n * USD);

    // Non-owner cannot reveal before closeTimestamp
    await assert.rejects(
      fx.desk.write.requestClearingReveal([seriesId], { account: fx.dealerB.account }),
      /AuctionStillOpen/
    );

    // Move past closeTimestamp and request reveal
    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);
    const reqTx = await fx.desk.write.requestClearingReveal([seriesId], {
      account: fx.dealerB.account, // anyone may trigger once closed
    });
    await fx.publicClient.waitForTransactionReceipt({ hash: reqTx });

    const handles = await fx.desk.read.getClearingHandles([seriesId]);
    const { clearValues, checkSignaturesArgs } =
      await fx.fhevm.client.decryptPublicValuesWithSignatures({
        encryptedValues: [...handles],
      });
    const clearNonComp = BigInt(clearValues[0].value as bigint | number);
    const clearBuckets = clearValues
      .slice(1)
      .map((v) => BigInt(v.value as bigint | number)) as [
      bigint, bigint, bigint, bigint,
      bigint, bigint, bigint, bigint,
      bigint, bigint, bigint, bigint,
      bigint, bigint, bigint, bigint,
    ];

    // Tampered clearNonComp must revert in FHE.checkSignatures
    await assert.rejects(
      fx.desk.write.finalizeClearing(
        [seriesId, clearNonComp + 1n, clearBuckets, checkSignaturesArgs.decryptionProof],
        { account: fx.issuer.account }
      )
    );

    // Tampered bucket must revert in FHE.checkSignatures
    const badBuckets = [...clearBuckets] as typeof clearBuckets;
    badBuckets[4] = badBuckets[4] - 100n;
    await assert.rejects(
      fx.desk.write.finalizeClearing(
        [seriesId, clearNonComp, badBuckets, checkSignaturesArgs.decryptionProof],
        { account: fx.issuer.account }
      )
    );

    // Honest finalizeClearing succeeds
    const finTx = await fx.desk.write.finalizeClearing(
      [seriesId, clearNonComp, clearBuckets, checkSignaturesArgs.decryptionProof],
      { account: fx.issuer.account }
    );
    await fx.publicClient.waitForTransactionReceipt({ hash: finTx });

    // Replay finalizeClearing must revert (InvalidPhase)
    await assert.rejects(
      fx.desk.write.finalizeClearing(
        [seriesId, clearNonComp, clearBuckets, checkSignaturesArgs.decryptionProof],
        { account: fx.issuer.account }
      ),
      /InvalidPhase/
    );

    // Settle once succeeds; double settle reverts (AlreadySettled)
    await fx.desk.write.settleTender([seriesId], { account: fx.dealerB.account });
    await assert.rejects(
      fx.desk.write.settleTender([seriesId], { account: fx.dealerB.account }),
      /AlreadySettled/
    );
  });

  it("6. Underfunded repo repay recovery, post-maturity liquidation, and 1:1 maturity par redemption", async () => {
    const fx = await deployFixture();
    const seriesId = 1n;

    await fx.fundAndAuthorize(fx.repoLender, 10_000_000n * USD);
    await fx.desk.write.fundRepoPoolClear([5_000_000n * USD], { account: fx.repoLender.account });

    await fx.fundAndAuthorize(fx.dealerB, 2_000_000n * USD);
    await fx.fundAndAuthorize(fx.dealerD, 1_000_000n * USD);

    await fx.submitComp(fx.dealerB, seriesId, 2, 2_000_000n * USD);
    await fx.submitComp(fx.dealerD, seriesId, 2, 1_000_000n * USD);

    await fx.networkHelpers.time.increaseTo(fx.closeTimestamp + 1n);
    await fx.runClearing(seriesId);

    await fx.desk.write.settleTender([seriesId], { account: fx.dealerB.account });
    await fx.desk.write.settleTender([seriesId], { account: fx.dealerD.account });

    // Dealer B opens 1-day repo on $1M cBOND and drains cUSD away so repay is underfunded
    const encB = await fx.fhevm.helpers.encryptUint64({
      value: 1_000_000n * USD,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    await fx.desk.write.openRepo([seriesId, encB.externalEuint64, encB.inputProof, 1], {
      account: fx.dealerB.account,
    });
    const balB = await fx.decryptBal(fx.cUSD, fx.dealerB);
    const encDrain = await fx.fhevm.helpers.encryptUint64({
      value: balB,
      contractAddress: fx.cUSD.address,
      userAddress: fx.dealerB.account.address,
    });
    await fx.cUSD.write.confidentialTransfer(
      [fx.rivalJ.account.address, encDrain.externalEuint64, encDrain.inputProof],
      { account: fx.dealerB.account }
    );
    assert.equal(await fx.decryptBal(fx.cUSD, fx.dealerB), 0n);

    // Underfunded repayRepo: returns 0 cBOND, keeps position intact
    await fx.desk.write.repayRepo([1n], { account: fx.dealerB.account });
    assert.equal(await fx.decryptBal(fx.bond, fx.dealerB), 1_000_000n * USD, "Collateral stays locked on underfunded repay");

    // Restore funds and repay successfully
    await fx.cUSD.write.faucetMint([fx.dealerB.account.address, balB + 1_000n * USD], {
      account: fx.issuer.account,
    });
    await fx.desk.write.repayRepo([1n], { account: fx.dealerB.account });
    assert.equal(await fx.decryptBal(fx.bond, fx.dealerB), 2_000_000n * USD, "Full cBOND returned on funded repay");

    // Dealer D opens 1-day repo and defaults -> liquidated after expiry
    const encD = await fx.fhevm.helpers.encryptUint64({
      value: 1_000_000n * USD,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerD.account.address,
    });
    await fx.desk.write.openRepo([seriesId, encD.externalEuint64, encD.inputProof, 1], {
      account: fx.dealerD.account,
    });
    const posD = await fx.desk.read.getRepoPosition([2n]);

    // Cannot liquidate before expiry
    await assert.rejects(
      fx.desk.write.liquidateExpiredRepo([2n], { account: fx.repoLender.account }),
      /RepoNotExpired/
    );

    // Advance past repo expiry and liquidate
    await fx.networkHelpers.time.increaseTo(posD.maturityTimestamp + 1n);
    await fx.desk.write.liquidateExpiredRepo([2n], { account: fx.repoLender.account });
    assert.equal(
      await fx.decryptBal(fx.bond, fx.issuer),
      1_000_000n * USD,
      "Defaulted cBOND collateral seized by pool owner"
    );

    // Maturity 1:1 par redemption
    await fx.desk.write.fundRedemptionReserve([seriesId, 3_000_000n * USD], {
      account: fx.repoLender.account,
    });
    // Cannot redeem before maturity
    const encRedeemEarly = await fx.fhevm.helpers.encryptUint64({
      value: 2_000_000n * USD,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    await assert.rejects(
      fx.desk.write.redeemAtMaturity([seriesId, encRedeemEarly.externalEuint64, encRedeemEarly.inputProof], {
        account: fx.dealerB.account,
      }),
      /NotMature/
    );

    await fx.networkHelpers.time.increaseTo(fx.maturityTimestamp);
    const usdBeforeRedeem = await fx.decryptBal(fx.cUSD, fx.dealerB);
    const encRedeem = await fx.fhevm.helpers.encryptUint64({
      value: 2_000_000n * USD,
      contractAddress: fx.desk.address,
      userAddress: fx.dealerB.account.address,
    });
    const redeemTx = await fx.desk.write.redeemAtMaturity(
      [seriesId, encRedeem.externalEuint64, encRedeem.inputProof],
      { account: fx.dealerB.account }
    );
    await fx.publicClient.waitForTransactionReceipt({ hash: redeemTx });
    const redeemHcu = await fx.fhevm.computeTransactionHCU(redeemTx);
    assert.ok(redeemHcu.globalHCU < 20_000_000, "redeemAtMaturity globalHCU < 20M");
    assert.ok(redeemHcu.maxHCUDepth < 5_000_000, "redeemAtMaturity maxHCUDepth < 5M");

    assert.equal(await fx.decryptBal(fx.bond, fx.dealerB), 0n, "Dealer B cBOND burned at maturity");
    assert.equal(
      (await fx.decryptBal(fx.cUSD, fx.dealerB)) - usdBeforeRedeem,
      2_000_000n * USD,
      "Dealer B redeemed 1:1 par in cUSD at maturity"
    );
  });
});
