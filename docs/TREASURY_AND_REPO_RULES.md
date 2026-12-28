# Metode Terbukti — Official US Treasury Auction (31 CFR Part 356) & GMRA Repo Formulas

Every formula in **Cedula** implements real statutory fixed-income market conventions—never ad-hoc hackathon math. Use the **Golden Test Vector** in Section 3 to verify unit tests in Stream 1 and live BSC Testnet execution in Stream 2.

---

## 1. US Treasury Single-Price Discount Bill Auction Rules (31 CFR Part 356)

Marketable short-term Treasury Bills and RWA Commercial Paper are zero-coupon discount instruments governed by the Uniform Offering Circular (**31 CFR Part 356**):

### A. Bank Discount Rate to Price per $100 Par (31 CFR Part 356, Appendix B)
Given:
- $d$ = Annualized High Discount Rate (Stop-Out Rate) in decimal (e.g., `4.50%` = `0.0450`, stored on-chain as `rateBps = 450` where `10_000 = 100.00%`)
- $t$ = Term to maturity in actual days (e.g., `91` days for a 13-Week Bill, `28` days for a 4-Week Bill)
- Money-market year basis = `360` days

$$\text{Price per \$100} = 100 \times \left(1 - \frac{d \times t}{360}\right)$$

In 6-decimal integer units (`PRICE_SCALE = 100_000_000` representing `$100.000000`, matching `cUSDC` 6 decimals):

```solidity
// rateBps: 450 = 4.50% (scale 10_000)
// discountPer100 = (100_000_000 * rateBps * termDays) / (10_000 * 360)
uint64 discountPer100 = uint64((uint256(100_000_000) * rateBps * termDays) / (uint256(10_000) * 360));
uint64 pricePer100 = 100_000_000 - discountPer100; // truncated to 6 decimal places per $100
```

### B. Equivalent Coupon-Issue Investment Rate (Bond Equivalent Yield, 365-Day Basis)
For bills with term $t \le 182$ days, the official Treasury press release reports the **Investment Rate** (Actual/365):

$$\text{Investment Rate} = \frac{100 - P}{P} \times \frac{365}{t}$$

In basis points (`10_000 = 100.00%`, or `100_000` for 3-decimal percent `X.XXX%`):
```solidity
// Returns rate in micro-percent (e.g. 4615 = 4.615%, or bps 462 = 4.62%)
uint64 investmentRateMilliPct = uint64(
    (uint256(100_000_000 - pricePer100) * 365 * 100_000) / (uint256(pricePer100) * termDays)
);
```

### C. Priority Waterfall & Single-Price Clearing (31 CFR § 356.20)
1. **Non-Competitive Priority (§ 356.20(a)(1)):**
   - Non-competitive tenders are capped per bidder (in real Treasury, `$10,000,000`; configurable per offering in Cedula, e.g. `$1,000,000`).
   - Total valid `nonCompTotal` is **subtracted first** from `offeringAmount`:
     `remainingForCompetitive = offeringAmount - min(nonCompTotal, offeringAmount)`.
   - All accepted non-competitive bidders pay the exact same clearing price determined by the competitive stop-out rate. *(Edge case: if `nonCompTotal >= offeringAmount`, competitive awards are `0`, stop-out defaults to `baseRateBps`, and non-competitive bids prorate at `ceil(offeringAmount * 10_000 / nonCompTotal)`).*
2. **Competitive Yield-Tick Sweep (§ 356.20(a)(2)):**
   - Sweep discretized discount-rate ticks `i = 0 .. T-1` from **lowest discount rate** (highest bond price = cheapest funding for issuer) to **highest discount rate**:
   - Let `cumComp` accumulate `clearBuckets[i]`. The **first** tick `s` where `cumComp >= remainingForCompetitive` is the **Stop-Out Tick (`highRateTick = s`)**.
   - *(Under-subscribed edge case: if total competitive demand across all ticks `< remainingForCompetitive`, `highRateTick = T - 1` (highest tick where demand > 0, or max ceiling tick) and `allottedAtHighBps = 10_000` = `100.00%`).*
3. **Proration ("Allotted at High") Rounding Rule (§ 356.20(a)(2)):**
   - Let `neededAtStopOut = remainingForCompetitive - sum_{i < s} clearBuckets[i]`.
   - Official 31 CFR § 356.20(a)(2) rule: divide `neededAtStopOut` by `clearBuckets[s]` and **round UP (ceiling) to the next hundredth of a whole percentage point** (`0.01%` = `1` unit on a `10_000` scale):
     ```solidity
     uint64 allottedAtHighBps = uint64(
         (uint256(neededAtStopOut) * 10_000 + clearBuckets[s] - 1) / clearBuckets[s]
     );
     if (allottedAtHighBps > 10_000) allottedAtHighBps = 10_000;
     ```
4. **35% Maximum Competitive Award Rule (§ 356.22(b)):**
   - No single bidder may be awarded more than **35% of the initial `offeringAmount`** in competitive tenders:
     `maxCompetitiveAward = (offeringAmount * 35) / 100`.
   - Enforced homomorphically **at tender submission** using `FHE.min(prevBidderCompTotal + actualPaid, maxCompetitiveAward)`.
5. **Summary Statistics for Press Release:**
   - **Bid-to-Cover Ratio:** `totalTendered / totalAccepted` (reported to 2 decimals, e.g., `2.45x`).
   - **Low Rate:** Rate of lowest tick `i` with `clearBuckets[i] > 0`.
   - **Median Rate:** Rate of accepted competitive tick where cumulative accepted competitive par reaches `50%` of total accepted competitive par.

---

## 2. Institutional Overnight / Term Repo Rules (ICMA GMRA · Actual/360)

Once bidders settle and hold `cBOND` (`ERC-7984`), they can access confidential short-term cash liquidity without selling their notes:

1. **Collateral Market Value ($MV$):**
   $$\text{MV} = \text{Pledged Par} \times \frac{\text{Price per \$100}}{100}$$
2. **Purchase Price (Initial Cash Disbursed after Haircut $H$):**
   $$\text{Purchase Price} = \text{MV} \times (1 - H)$$
   *Combined single-step plaintext factor (saves 1.92M HCU depth!):*
   ```solidity
   // combinedFactor_1e10 = pricePer100 (scale 1e8) * (10_000 - haircutBps) (scale 1e4) / 100
   // scale = 1e10 (fits easily in uint64: max 100_000_000 * 10_000 / 100 = 10_000_000_000 = 1e10)
   uint64 purchaseFactor1e10 = uint64((uint256(pricePer100) * (10_000 - haircutBps)) / 100);
   euint64 purchasePrice = FHE.mulDiv(actualPledgedPar, purchaseFactor1e10, 10_000_000_000);
   ```
3. **Repurchase Price (Actual/360 Money-Market Convention):**
   $$\text{Price Differential (Repo Interest)} = \text{Purchase Price} \times R_{\text{repo}} \times \frac{\text{repoDays}}{360}$$
   $$\text{Repurchase Price} = \text{Purchase Price} + \text{Price Differential}$$
   ```solidity
   // numerator = repoRateBps * repoDays, denominator = 10_000 * 360 = 3_600_000
   uint64 interestFactorNum = uint64(uint256(repoRateBps) * repoDays);
   euint64 repoInterest = FHE.mulDiv(purchasePrice, interestFactorNum, 3_600_000);
   euint64 repurchasePrice = FHE.add(purchasePrice, repoInterest);
   ```
4. **Repayment & Default:**
   - **Repay before `repoMaturity`:** Borrower transfers `actualRepaid = settlementToken.confidentialTransferFrom(msg.sender, address(this), repurchasePrice)`. Using `ebool fullPaid = FHE.ge(actualRepaid, repurchasePrice)`, if `fullPaid` is true, return `pledgedPar` of `cBOND` to borrower and keep `repurchasePrice` (refunding any overpayment); if false (underfunded caller), return `0` `cBOND` and immediately refund `actualRepaid` so partial/failed repayment never eats funds or unlocks collateral!
   - **Default after `repoMaturity`:** Liquidity pool seizes pledged `cBOND` collateral cleanly.

---

## 3. Golden Numerical Test Vector (Mandatory Reconciliation Benchmark)

Every unit test suite MUST assert these exact numbers for a **13-Week (`91-day`) `$10,000,000` Offering** (`baseRate = 4.25%` (`425 bps`), `step = 5 bps`, 16 ticks `4.25%..5.00%`, `35% cap = $3,500,000`):

- **Inputs (all 6 decimals, `_000000` omitted below for readability):**
  1. **Retail / Treasury Fund A (Non-Competitive):** Tenders `$1,000,000` par → **Accepted Non-Comp = `$1,000,000`**. Remaining for Competitive = `$9,000,000`.
  2. **Dealer B (Competitive @ Tick 2 = `4.35%`):** Tenders `$3,000,000` par → Within `$3.5M` cap → Bucket 2 = `$3,000,000`.
  3. **Whale Dealer C (Competitive @ Tick 4 = `4.45%`):** Attempts to tender `$5,000,000` par (`50%` of issue!) → **Homomorphically capped to `$3,500,000` (`35%` rule)**; `$1,500,000` excess immediately refunded in `cUSD`; Bucket 4 = `$3,500,000`.
  4. **Dealer D (Competitive @ Tick 6 = `4.55%`):** Tenders `$2,000,000` par → Bucket 6 = `$2,000,000`.
  5. **Dealer E (Competitive @ Tick 6 = `4.55%`):** Tenders `$2,000,000` par → Bucket 6 total = `$4,000,000`.
  6. **Hedge Fund F (Competitive @ Tick 10 = `4.75%`):** Tenders `$3,000,000` par → Bucket 10 = `$3,000,000`.

- **Expected Clearing Waterfall Outputs (`finalizeClearing`):**
  - Cumulative Competitive Demand:
    - Tick 2 (`4.35%`): `$3,000,000` (< `$9,000,000`)
    - Tick 4 (`4.45%`): `$3,000,000 + $3,500,000 = $6,500,000` (< `$9,000,000`)
    - Tick 6 (`4.55%`): `$6,500,000 + $4,000,000 = $10,500,000` ($\ge$ `$9,000,000` → **STOP-OUT!**)
  - **Stop-Out Tick:** `6` → **High Rate = `4.550%` (`455 bps`)**
  - **Needed at Stop-Out:** `$9,000,000 - $6,500,000 = $2,500,000` out of `$4,000,000` at Tick 6
  - **Allotted at High:** `$2,500,000 / $4,000,000 = 62.50%` (`6250` on `10_000` scale)
  - **Discount per $100:** `100_000_000 * 455 * 91 / (10_000 * 360) = 1_150_138` (`$1.150138`)
  - **Price per $100:** `100_000_000 - 1_150_138 = 98_849_862` (**`$98.849862` per `$100` par**)
  - **Investment Rate (365-day):** `(1_150_138 * 365 * 100_000) / (98_849_862 * 91) = 4667` (**`4.667%`**)
  - **Low Rate:** `4.350%` (`435 bps`) | **Median Rate:** `4.450%` (`445 bps`, since 50% of `$9M` competitive accepted = `$4.5M` falls inside Tick 4's `[$3.0M, $6.5M]` cumulative band!)
  - **Total Tendered (post-35%-cap valid book):** `$1,000,000` (Non-Comp) + `$13,500,000` (Comp) = `$14,500,000` → **Bid-to-Cover = `1.45x`**

- **Expected Individual Confidential Settlements (`settleTender`):**
  - **Fund A (Non-Comp `$1M`):** Receives **`1,000,000.000000 cBOND`**, pays `$988,498.620000`, receives **`$11,501.380000 cUSD` discount refund**.
  - **Dealer B (Tick 2 `$3M`):** Receives **`3,000,000.000000 cBOND`**, pays `$2,965,495.860000`, receives **`$34,504.140000 cUSD` discount refund** (won at uniform `4.55%` even though they bid `4.35%`!).
  - **Whale C (Tick 4 `$3.5M` capped):** Receives **`3,500,000.000000 cBOND`**, pays `$3,459,745.170000`, receives **`$40,254.830000 cUSD` discount refund** (on top of the `$1.5M` excess returned at bid time).
  - **Dealers D & E (Tick 6 `$2M` each, prorated `62.50%`):** Each receives **`1,250,000.000000 cBOND`**, pays `$1,235,623.275000` (`1_235_623_275000` base units), receives **`$764,376.725000 cUSD` refund**.
  - **Hedge Fund F (Tick 10 `$3M`, out-of-the-money):** Receives **`0 cBOND`** and **`$3,000,000.000000 cUSD` full refund** (and nobody on-chain ever learns they bid `4.75%` or lost!).

- **Expected Overnight Repo Vector (`openRepo` on Dealer B's `3,000,000 cBOND`, `2.00%` haircut, `4.80%` repo rate, `1` day):**
  - Market Value = `$2,965,495.860000`
  - Purchase Price (`2%` haircut, `purchaseFactor1e10 = 98_849_862 * 9800 / 100 = 9_687_286_476`):
    `3_000_000_000000 * 9_687_286_476 / 10_000_000_000 = 2_906_185_942800` (**`$2,906,185.942800 cUSD` disbursed**)
  - Overnight Repo Interest (`480 bps`, `1` day):
    `2_906_185_942800 * 480 / 3_600_000 = 387_491459` (**`$387.491459 cUSD`**)
  - Repurchase Price = **`$2,906,573.434259 cUSD`** (`2_906_573_434259` base units).
