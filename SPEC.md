# SPEC.md — Cedula Master Architecture & Product Specification

- **Project Name:** **Cedula** *(1 word — from financial/legal cédula: sovereign debt certificate / covered treasury note)*
- **Hackathon & Track:** BNB Privacy Hackathon (HackQuest) — **Zama: Confidential Onchain Finance ($10,000 cUSDT)**
- **Target Network:** **BNB Smart Chain Testnet** (`chainId: 97`, `ZamaBscConfig`)
- **Submission Deadline:** January 15, 2027, 23:59 UTC

---

## 1. Problem & Why FHE Is Essential (Zama Criterion #1)

Primary fixed-income issuance (sovereign T-bills, corporate commercial paper, RWA discount notes) and institutional overnight repo markets **break completely on transparent blockchains**:
1. **Auction Bid Shading & Curve Sniping:** If competitive yield bids and sizes sit in cleartext on-chain, rival dealers observe the live demand curve and snipe 1 bps below the stop-out yield in the final block, raising borrowing costs for issuers and exposing dealer liquidity urgency.
2. **Concentration Cap Paradox (31 CFR § 356.22):** Real Treasury auctions cap any single institution at **35% of the offering amount**. On transparent rails, enforcing this cap exposes whale demand; in off-chain auctions, bidders must blindly trust a centralized auctioneer.
3. **Repo Stigma ("Window Guidance" Leak):** In institutional money markets, pledging Treasury collateral into an overnight repo facility on a transparent ledger broadcasts acute cash distress to competitors, triggering predatory front-running.

**What Cedula unlocks with Zama FHEVM v0.14 + ERC-7984:**
- Institutions submit **double-encrypted competitive tenders** (`externalEuint8 encryptedTick` + `externalEuint64 encryptedParAmount`), keeping **both their bid yield rate and dollar size confidential**.
- The smart contract enforces the **35% Maximum Award Rule homomorphically** (`FHE.min`) without revealing whether any institution hit the cap.
- After auction close, **only the aggregate demand per yield tick** is publicly decrypted via KMS proof (`FHE.checkSignatures`) to publish an official **US Treasury-grade Auction Results sheet** (Stop-Out High Rate, Price per $100, Investment Rate, Allotted at High %, Bid-to-Cover), while **every individual tender—especially losing and capped bids—remains encrypted forever**.
- Winners receive **`cBOND` (`ERC-7984` Confidential Zero-Coupon Discount Notes)** plus their uniform-price discount surplus in `cUSDC`, and can immediately pledge `cBOND` into **Cedula's Confidential Overnight Repo Facility** without revealing position size to the market.

---

## 2. Confidentiality Design Matrix (Zama Criterion #2)

| Data Element | On-Chain Representation | Visibility During Bidding | Visibility After Clearing | Who Can Decrypt? |
| :--- | :--- | :--- | :--- | :--- |
| Offering terms (CUSIP/Series ID, Offering Par, Term Days, Min/Step Yield Ticks, Deadlines) | Plaintext (`uint64`, `uint16`) | Public | Public | Everyone |
| Bidder wallet address & participation timestamp | Plaintext (`address`) | Public (KYC/permissioned dealer) | Public | Everyone |
| Individual Competitive **Bid Yield Rate** | `euint8` (`0..15` tick index) | **Encrypted** | **Encrypted Forever** | Bidder (`FHE.allow`) + Designated Compliance Auditor (optional selective disclosure) |
| Individual **Tender Par Amount** (Comp & Non-Comp) | `euint64` (6 decimals) | **Encrypted** | **Encrypted Forever** | Bidder + Designated Compliance Auditor |
| Whether a bidder exceeded the **35% Statutory Cap** | `euint64` (`FHE.min`) | **Encrypted** | **Encrypted Forever** | Bidder + Designated Compliance Auditor |
| Aggregate Par Tendered per Yield Tick (`bucketDemand[0..15]` & `nonCompTotal`) | `euint64` → KMS `publicDecrypt` | **Encrypted** | **Public (KMS-verified)** | Everyone, *only after `closeTime`* via `FHE.makePubliclyDecryptable` + `FHE.checkSignatures` |
| Clearing Stop-Out Yield, Price per $100, Allotted at High %, Bid-to-Cover | Plaintext (`uint64`, `uint32`) | Not yet computed | **Public** | Everyone (official clearing press release) |
| Individual `cBOND` Allocation & `cUSDC` Refund | `euint64` (`ERC-7984`) | N/A | **Encrypted Forever** | Bidder only (uniform call graph hides win/loss) |
| Repo Collateral Pledged (`cBOND`) & Cash Borrowed (`cUSDC`) | `euint64` (`ERC-7984`) | **Encrypted** | **Encrypted Forever** | Repo Borrower + Designated Risk Auditor |

---

## 3. Smart Contract Architecture (3 Core Contracts)

### A. Settlement Asset: Official Zama `cUSDCMock` (`ERC-7984`) + Local Test Mock
- **Live BSC Testnet (`chainId: 97`):** Integrate Zama's **official** `cUSDCMock` (`0xbD875FBC6048461f703691793049Da082CeF9e78`, 6 decimals, registered in Zama's on-chain `Wrappers Registry` `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43`).
  - *Verified On-Chain Fact:* Its underlying `USDCMock` (`0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`) exposes a **public, permissionless `mint(address,uint256)` (`0x40c10f19`)**! Our UI can mint `$10,000,000 USDCMock` and wrap/shield directly into official `cUSDCMock` via `@zama-fhe/react-sdk`'s `useShield` so judges see real official Zama tokens in `app.zama.org` and their wallet.
- **Local Hardhat 3 Unit Tests (`chainId: 31337`):** Deploy a local `MockConfidentialUSD` (`ERC7984` + `ZamaBscConfig`, 6 decimals) matching `IERC7984` 1:1.

### B. `CedulaBond.sol` (Confidential Zero-Coupon Treasury Note — `ERC-7984`)
- Inherits `ZamaBscConfig`, `ERC7984`, `Ownable2Step`.
- Represents one bond series (e.g., `CDL-13W-2027A`, 91-day Zero-Coupon Note, 6 decimals where `1_000_000 = $1.00` par redemption value at `maturityTimestamp`).
- Only `CedulaDesk` can `mintConfidential(address to, euint64 parAmount)` upon auction settlement and `burnConfidential(address from, euint64 parAmount)` upon maturity par redemption (`1 cBOND -> 1.00 cUSD`).

### C. `CedulaDesk.sol` (31 CFR Part 356 Single-Price Auction + GMRA Overnight Repo)
Inherits `ZamaBscConfig`, `ReentrancyGuard`, `Ownable2Step`.

1. **`createOffering(OfferingParams params)`**:
   - Configures `offeringAmount` (e.g. `$10,000,000`), `termDays` (e.g. `91` for 13-Week Bill), `baseRateBps` (e.g. `425` = `4.25%`), `tickStepBps` (`5` bps → 16 ticks covering `4.25%`..`5.00%`), `nonCompCapPerUser` (e.g. `$1,000,000`), `auditor` address, and `closeTimestamp`.
   - Initializes `maxCompetitiveAward = (offeringAmount * 35) / 100` (35% rule).
2. **`submitNonCompetitiveTender(uint256 seriesId, externalEuint64 extParAmount, bytes calldata inputProof)`**:
   - Imports `requested = FHE.fromExternal(extParAmount, inputProof)`.
   - Pulls `actualPaid = settlementToken.confidentialTransferFrom(msg.sender, address(this), requested)` (1:1 max par escrow in `cUSD`).
   - Enforces per-bidder non-competitive limit (`FHE.min(prevNonComp + actualPaid, nonCompCapPerUser)`), refunds any over-cap excess immediately in `cUSD`, adds accepted delta to `nonCompTotal` and `userNonComp[seriesId][msg.sender]`, grants `FHE.allowThis` + `FHE.allow(..., msg.sender)` + `FHE.allow(..., auditor)`.
3. **`submitCompetitiveTender(uint256 seriesId, externalEuint8 extTick, externalEuint64 extParAmount, bytes calldata inputProof)`**:
   - Imports `tick = FHE.fromExternal(extTick, inputProof)` and `requested = FHE.fromExternal(extParAmount, inputProof)`.
   - Pulls `actualPaid = settlementToken.confidentialTransferFrom(msg.sender, address(this), requested)`.
   - Validates `tick < 16` homomorphically (`ebool validTick = FHE.lt(tick, 16); euint64 validAmount = FHE.select(validTick, actualPaid, FHE.asEuint64(0))`).
   - Applies **35% Statutory Award Limit** (`31 CFR § 356.22`): caps cumulative competitive tender per bidder at `maxCompetitiveAward` via `FHE.min`, immediately returning any excess (`actualPaid - acceptedDelta`) in `cUSD` so unaccepted collateral is never locked.
   - Obliviously updates all `16` yield buckets:
     ```solidity
     for (uint8 i = 0; i < 16; ++i) {
         ebool hit = FHE.eq(tick, i);
         euint64 delta = FHE.select(hit, acceptedDelta, zero64);
         bucketDemand[seriesId][i] = FHE.add(bucketDemand[seriesId][i], delta);
         FHE.allowThis(bucketDemand[seriesId][i]);
         userBucketBid[seriesId][msg.sender][i] = FHE.add(userBucketBid[seriesId][msg.sender][i], delta);
         FHE.allowThis(userBucketBid[seriesId][msg.sender][i]);
         FHE.allow(userBucketBid[seriesId][msg.sender][i], msg.sender);
         if (auditor != address(0)) FHE.allow(userBucketBid[seriesId][msg.sender][i], auditor);
     }
     ```
4. **`requestClearingReveal(uint256 seriesId)`** *(Step 1 of Public Decryption)*:
   - Callable by anyone once `block.timestamp >= closeTimestamp` (or early close by issuer in demo mode).
   - Marks **only** the `17` aggregate handles (`nonCompTotal` + `bucketDemand[0..15]`) with `FHE.makePubliclyDecryptable`, stores their `bytes32[17]` array, transitions phase `Open -> RevealPending`, and emits `ClearingRevealRequested(seriesId, handles)`.
5. **`finalizeClearing(uint256 seriesId, uint64 clearNonComp, uint64[16] calldata clearBuckets, bytes calldata decryptionProof)`** *(Step 3 of Public Decryption)*:
   - Verifies KMS signatures via `FHE.checkSignatures(storedHandles, abi.encode(clearNonComp, clearBuckets...), decryptionProof)`.
   - Transitions phase `RevealPending -> Finalized` (preventing replay).
   - Executes deterministic **31 CFR § 356.20** waterfall in plaintext (0 HCU): subtracts accepted non-competitive total from `offeringAmount`, sweeps ticks `0..15` from lowest discount rate to highest until remaining offering is filled, determines `stopOutTick`, `highRateBps`, `allottedAtHighBps` (ceiling to `0.01%`), `pricePer100` (6 decimals), `investmentRateBps`, `medianRateBps`, `lowRateBps`, and `bidToCoverBps`.
6. **`settleTender(uint256 seriesId)`**:
   - Computes user's encrypted `wonPar`:
     - `wonPar = userNonComp` (or prorated if non-comp alone exceeded offering)
     - `+ sum_{i < stopOutTick} userBucketBid[i]`
     - `+ FHE.mulDiv(userBucketBid[stopOutTick], allottedAtHighBps, 10_000)`
   - Computes uniform purchase cost: `cost = FHE.mulDiv(wonPar, pricePer100_1e6, 100_000_000)`.
   - Computes `refund = FHE.sub(userTotalEscrowed, cost)` (includes both 100% of losing high-yield bids AND the uniform-price discount surplus on winning bids!).
   - Uniformly calls `bondToken.mintConfidential(msg.sender, wonPar)` AND `settlementToken.confidentialTransfer(msg.sender, refund)`.
7. **Confidential Overnight Repo Facility (`openRepo`, `repayRepo`, `liquidateExpiredRepo`)**:
   - Pre-funded `cUSD` Repo Liquidity Pool with configurable `haircutBps` (e.g. `200` = `2.00%` haircut) and `repoRateBps` (e.g. `480` = `4.80%` annualized, Actual/360).
   - `openRepo(seriesId, extBondPar, inputProof, termDays)`: pulls `actualPledgedBond = bondToken.confidentialTransferFrom(msg.sender, address(this), requestedBond)`, values collateral at `marketValue = FHE.mulDiv(actualPledgedBond, clearingPricePer100, 100_000_000)`, applies GMRA haircut `purchasePrice = FHE.mulDiv(marketValue, 10_000 - haircutBps, 10_000)`, transfers `purchasePrice` in `cUSD` to borrower, and records encrypted `repurchasePrice` (`purchasePrice + interest`) with selective ACL disclosure to `msg.sender` and `auditor`.

---

## 4. HCU Budget Verification Table (Zama v0.14 Limits)

- **BSC Testnet Default Transaction Limit:** `20,000,000 HCU`
- **BSC Testnet Default Depth Limit:** `5,000,000 HCU`

| Contract Function | Dominant FHE Operations (`euint64` / `euint8`) | Estimated Total HCU | Estimated Depth HCU | Margin vs Limit |
| :--- | :--- | ---: | ---: | :--- |
| `submitNonCompetitiveTender` | `confidentialTransferFrom` (~480k) + `add` (162k) + `min` scalar (150k) + 2×`sub` (324k) + refund transfer (~480k) | **~1,600,000** | **~950,000** | **92% headroom** |
| `submitCompetitiveTender` (16 ticks) | Transfer (~480k) + `lt`/`select`/`min`/2×`sub` (~680k) + 16 × [`eq` `euint8` scalar (55k) + `select` (55k) + 2×`add` `euint64` (324k)] (= 6,944k) + excess refund (~480k) | **~8,584,000** | **~1,450,000** | **57% tx / 71% depth headroom** |
| `requestClearingReveal` | 17 × `FHE.makePubliclyDecryptable` (ACL flag only, 0 arithmetic HCU) | **0** | **0** | **100% headroom** |
| `finalizeClearing` | `FHE.checkSignatures` + pure plaintext 31 CFR § 356.20 waterfall | **0** | **0** | **100% headroom** |
| `settleTender` | ≤16 × `add` (≤2,592k) + 2 × `mulDiv` scalar (3,842k) + `sub` (162k) + `cBOND` mint (~162k) + `cUSD` transfer (~480k) | **~7,238,000** | **~4,800,000** *(use balanced tree sum for ticks < stopOut to keep depth < 2,900,000!)* | **64% tx / 42% depth headroom** |
| `openRepo` | `cBOND` transfer (~480k) + 3 × `mulDiv` scalar (5,763k) + `add` (162k) + `cUSD` transfer (~480k) | **~6,885,000** | **~3,600,000** *(compute interest from `purchasePrice` or combine scalar multiplier to 2 `mulDiv`s → depth ~2,560,000!)* | **65% tx / 49% depth headroom** |

> **Critical Depth Optimization Note (from table above):**
>1. In `settleTender`, sum winning ticks `0 .. stopOutTick-1` via **pairwise binary tree addition** (`depth = ceil(log2(16)) = 4` `add`s = `648,000` depth HCU) instead of a linear accumulator chain (`15 × 162,000 = 2,430,000` depth HCU) before running `mulDiv` (`1,921,000` HCU)!
>2. In `openRepo`, combine `clearingPricePer100 * (10_000 - haircutBps)` into a **single plaintext uint64 numerator** before calling `FHE.mulDiv` once (`1,921,000` HCU), instead of chaining two sequential `FHE.mulDiv` calls! That cuts `openRepo` HCU depth in half (`~2.5M` → `~1.4M`)!
