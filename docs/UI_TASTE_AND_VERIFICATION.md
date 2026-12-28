# Extract Taste & Bukti Konkret — Institutional UI Benchmarks, Press Release Format & Verification Gates

To stand out among 124 Zama submissions, **Cedula** must look and behave like an authentic **Fixed-Income Institutional Execution Desk**—never like a generic crypto meme launchpad or dark-neon AI template.

---

## 1. Extract Taste: 3 Real-World UI/UX & Document Benchmarks

### Benchmark 1: US Treasury Bureau of the Fiscal Service — Official Auction Results Release
Once an offering reaches `Finalized` status, Cedula renders a canonical **Official Auction Results Term Sheet** mirroring the exact layout published by TreasuryDirect / Bureau of the Fiscal Service (`TREASURY NEWS` competitive results sheet):

```text
CEDULA FIXED-INCOME ISSUANCE DESK · BNB SMART CHAIN TESTNET
OFFICIAL SINGLE-PRICE AUCTION RESULTS (KMS SIGNATURE VERIFIED)
──────────────────────────────────────────────────────────────────────────
Series & Term:           91-Day Commercial Paper Discount Note (CDL-13W-01)
Settlement Asset:        Confidential USD (ERC-7984 · 6 Decimals)
Bond Token Address:      0x... (ERC-7984 Zero-Coupon Par Redemption)
Statutory Rule Engine:   31 CFR Part 356 Single-Price · 35% Max Award Cap

HIGH RATE (STOP-OUT):    4.550%          PRICE PER $100:       98.849862
ALLOTTED AT HIGH:        62.50%          INVESTMENT RATE:      4.667%
MEDIAN RATE:             4.450%          LOW RATE:             4.350%
BID-TO-COVER RATIO:      1.45x           INDIVIDUAL BIDS:      [0 REVEALED]

AMOUNTS TENDERED AND ACCEPTED (Aggregate KMS Public Proof Only)
Tender Class                  Tendered (cUSD Par)      Accepted (cUSD Par)
──────────────────────────────────────────────────────────────────────────
Competitive                        $13,500,000.00            $9,000,000.00
Noncompetitive                      $1,000,000.00            $1,000,000.00
──────────────────────────────────────────────────────────────────────────
TOTAL                              $14,500,000.00           $10,000,000.00
```

### Benchmark 2: Tradeweb Institutional Treasury Yield Ladder & Ticket
- **Split-Desk Layout (2-Column Dense Institutional Grid):**
  - **Left (60%):** Active Offering Header + **16-Tick Yield Ladder Table** (`4.25%` to `5.00%` in `5 bps` rows, showing implied `Price per $100` and `365d Investment Yield` per row). While bidding is `OPEN`, the *Demand* column displays a crisp cryptographic badge `SEALED · euint64 (0x7f3a…c912)` for every tick; after `FINALIZED`, rows up to the Stop-Out Tick highlight cleanly with verified KMS aggregate demand bars and the Stop-Out cut-off line.
  - **Right (40%):** Execution Ticket with segmented tabs: **[1. Competitive Tender]** (click any row in the Yield Ladder to pre-fill rate tick, enter Par Size, live preview of discounted cash vs max par escrow, 1-click *Encrypt & Submit Tender*), **[2. Non-Competitive Tender]**, and **[3. Overnight Repo Facility]** (select settled `cBOND`, view `2.00%` GMRA haircut, `4.80%` Actual/360 overnight rate, encrypted disbursement & repurchase preview).

### Benchmark 3: Superstate (`USTB`) & Carta Visual Typography System
- **Color Palette:** High-contrast light editorial paper or crisp slate-charcoal institutional terminal—**strictly ZERO purple/cyan neon gradients, ZERO glowing orbs, ZERO glassmorphism blur, ZERO emojis in UI chrome**.
  - Surface: Warm Alabaster `#FAF9F6` / Crisp White `#FFFFFF` with `1px solid #E2E4E9` hairline borders, Deep Navy/Ink `#0F172A` primary text, Muted Slate `#475569` labels, Forest Emerald `#065F46` (`#ECFDF5` bg) for `[KMS VERIFIED / SETTLED]`, Amber Ochre `#92400E` (`#FFFBEB` bg) for `[FHE SEALED · euint64]`.
- **Typography:**
  - Headings / Document Titles: Editorial serif or sharp geometric grotesk (`Newsreader` / `Instrument Serif` or `Plus Jakarta Sans`).
  - All Yields, Prices per $100, Ciphertext Handles, and Dollar Amounts: **Monospace / Tabular Numerals** (`JetBrains Mono` or `IBM Plex Mono` with `font-variant-numeric: tabular-nums` mandatory so decimals align vertically to 6 places!).
- **Frictionless Judge Onboarding Bar (Top Strip):**
  - Persistent 3-step institutional readiness strip at top of desk:
    `[Step 1: Mint 10M Testnet cUSD]` → `[Step 2: Authorize Desk Operator (ERC-7984)]` → `[Step 3: Decrypt Desk Portfolio (EIP-712 Permit)]`.
  - Plus a dedicated **[Compliance Auditor View]** switcher demonstrating Zama ACL selective disclosure (`FHE.allow(..., auditor)`): shows how an authorized regulator/auditor address can verify 35% rule compliance without exposing bids to rival dealers or the public.

---

## 2. Concrete Verification Checklist ("Bukti Konkret" Before Completion)

No workstream may be declared complete without generating and verifying its mandatory proof artifacts:

### Gate 1 Proofs (End of Stream 1 — Smart Contracts)
- [ ] `npx hardhat test` passes 100% of test cases on Hardhat 3 (`@fhevm/hardhat-plugin-v3`).
- [ ] **Exact Golden Vector Reconciliation Table** printed in test output and verified to **0 base-unit discrepancy**:
  - `highRateBps == 455` (`4.55%`)
  - `allottedAtHighBps == 6250` (`62.50%`)
  - `pricePer100 == 98_849_862` (`$98.849862`)
  - `investmentRateMilliPct == 4667` (`4.667%`)
  - Fund A, Dealer B, Whale C (35% capped from `$5M` to `$3.5M`), Dealers D & E (`62.50%` prorated), and Loser F (`0 cBOND`, `$3M cUSD` refund) match `docs/TREASURY_AND_REPO_RULES.md` Section 3 to the exact 6th decimal!
  - Overnight Repo disbursement (`2_906_185_942800`) and repurchase (`2_906_573_434259`) match to the exact base unit.
- [ ] **Adversarial & ACL Negative Tests Pass:**
  - Bidder with `0 cUSD` submitting `$5M` encrypted bid receives `0 cBOND` and `0 cUSD` refund (zero-balance exploit blocked).
  - Unauthorized third party attempting `decryptUint64` on another dealer's bid handle or `cBOND` balance fails with ACL authorization error, while designated `auditor` succeeds.
  - Replay or tampered cleartext passed to `finalizeClearing` reverts in `FHE.checkSignatures`.

### Gate 2 Proofs (End of Stream 2 — BSC Testnet Live Execution)
- [ ] `deployments/bscTestnet.json` contains verified Chain ID `97` contract addresses for `CedulaUSD`, `CedulaBond`, and `CedulaDesk` (plus official `cUSDCMock` `0xbD875FBC6048461f703691793049Da082CeF9e78` reference).
- [ ] Real on-chain BSC Testnet smoke script (`scripts/smoke-bsc-testnet.ts`) executes and logs **real `testnet.bscscan.com` transaction hashes** for:
  1. Faucet mint + `setOperator`
  2. Encrypted Non-Competitive & Competitive tender submission
  3. `requestClearingReveal` + real Zama Testnet Relayer `decryptPublicValues` + `finalizeClearing` (`FHE.checkSignatures` verified on BSC Testnet!)
  4. `settleTender` (`cBOND` mint + `cUSD` discount surplus refund)
  5. `openRepo` & `repayRepo`

### Gate 3 Proofs (End of Stream 3 — Institutional Web UI & Submission Readiness)
- [ ] Production frontend build (`npm run build`) completes with **0 TypeScript or bundler errors**.
- [ ] COOP/COEP headers verified active for multi-threaded WASM FHE encryption; SSR `window is not defined` errors absent.
- [ ] Zero wallet popups on initial page load (`DecryptGate` via `useHasPermit` verified).
- [ ] All 4 HackQuest + Zama deliverables prepared:
  1. Public GitHub repository with clean architecture, setup instructions, and Confidentiality Design Matrix.
  2. Live deployed web application URL connected to BNB Smart Chain Testnet.
  3. 3-minute pitch & live demo script covering the exact judging rubric (*Use case, Confidentiality design, Functionality, UX, Mainnet readiness*).
  4. X thread / article draft introducing **Cedula**.
