# Institutional UI Design System & Verification Gates

To stand out in the Zama Confidential Onchain Finance track, **Cedula** is designed as an authentic, calm **Editorial Fixed-Income Primary Issuance Platform**—free from dark-neon crypto clichés, nested card clutter, or raw Solidity debug jargon.

---

## 1. Shipped Design System & Real-World Benchmarks

### Benchmark 1: US Treasury Bureau of the Fiscal Service — Official Clearing Announcement
When an offering reaches `Finalized` status (e.g., `CDL-13W-27A`), Cedula publishes an **Auction Clearing Announcement** mirroring TreasuryDirect / Bureau of the Fiscal Service single-price auction releases (`Stop-out rate`, `Issue price per $100`, `Median / Low rate`, `Annualized yield`, `Bid-to-cover`, and KMS-verified aggregate `Competitive` vs `Non-competitive` tendered/accepted totals—with **0 individual bids disclosed** and a dynamic on-chain BscScan proof link).

### Benchmark 2: Superstate & Stripe Editorial Canvas Architecture
- **Zero "Box-in-a-Box" Nesting:**
  - **Left Column (`7/12`, Open `#FFFFFF` Canvas):** Borderless series switcher, editorial `Newsreader` title (`32px–36px`), 3 single-line hairline key figures (`26px–28px`, guaranteed non-wrapping), open-canvas **16-Column Interactive Discount Spectrum** (when `Open`) or **Cleared Demand Distribution** chart (when `Finalized`), and borderless tables with **Sticky Table Headers** (`sticky top-16`) pinned smoothly beneath the TopBar during vertical scroll.
  - **Right Column (`5/12`, Single Soft `#F8FAFC` Order Slip):** One clean container with underline mode tabs (`Competitive` | `Non-Competitive`), flat rate stepper, `20px` order amount input, 3-line plain-English cost summary (`Estimated cost`, `Deposit required`, `Estimated discount`), and a `48px` **Sovereign Treasury Navy (`#162B4D`)** primary CTA.
- **Focused Primary Issuance IA:**
  - Top navigation contains strictly 2 items: **`Offerings`** and **`Compliance`**.
  - Post-settlement capabilities (**`Overnight Financing`**, permissionless **`Expired Positions`** liquidation, and **`Maturity Redemption (1:1 Par)`**) surface contextually inside `Finalized` offerings without cluttering active primary auctions.
  - **`Convert USDC ↔ cUSDC`** (`Shield` / `Unshield` / `Resume Pending Unshield` via `@zama-fhe/sdk` `WrappedToken`) opens cleanly in a dedicated modal from the TopBar & wallet menu.
- **Typography & Human Language:**
  - Serif Display: `Newsreader` (`500`, `600`)
  - UI Body (`15px` base, `14px` secondary, `16px` CTAs): `IBM Plex Sans` (`400`, `500`, `600`)
  - Tabular Financial Numerals (`font-variant-numeric: tabular-nums`): `IBM Plex Mono` (`400`, `500`, `600`)
  - Zero raw Solidity variable leaks (`Tick 00..15`, `euint8`, `FHE.min`, `cUSDCMock`) on primary trading surfaces; full technical proofs live inside the collapsible **`Mainnet Readiness & On-Chain Proofs`** section on the `Compliance` page.

---

## 2. Concrete Verification Checklist (All Gates Passed)

### Gate 1 Proofs — Smart Contracts & Mathematics
- [x] `npx hardhat test` passes `6/6` suites on Hardhat 3 (`@fhevm/hardhat-plugin-v3`).
- [x] **Exact Golden Vector Reconciliation** verified to **0 base-unit discrepancy** against `31 CFR Part 356` single-price auction & GMRA `Actual/360` repo formulas.
- [x] **Adversarial & ACL Negative Tests Pass:** zero-balance ERC-7984 bid exploit blocked, split-whale 35% cap enforced homomorphically, unauthorized third-party decryption rejected while designated `auditor` succeeds, and tampered KMS cleartext reverts in `FHE.checkSignatures`.

### Gate 2 Proofs — Live BNB Smart Chain Testnet (`Chain ID 97`)
- [x] `deployments/bscTestnet.json` records live verified contracts (`CedulaDesk` `23,332B / 24,576B` EIP-170, official Zama `cUSDCMock`, `CedulaBond` Series #1, #2, and #3).
- [x] End-to-end KMS clearing, uniform settlement, and overnight repo open/repay verified on Series #1 (`CDL-13W-27A`).
- [x] **Live 3-Wallet Role Separation & Zama KMS ACL Proof** executed on Series #3 (`CDL-13W-27C`): `Issuer` (`0x9cc7…20f5`) ≠ `Independent Auditor` (`0x5f6C…eF05`) ≠ `Primary Dealer` (`0x1b17…DAE6`), proving live on BSC Testnet that `Owner` is cryptographically rejected by Zama KMS while `Independent Auditor` verifies a `$450k → $350k` homomorphically capped whale bid.

### Gate 3 Proofs — Web Application, Multi-RPC Resilience & Submission Kit
- [x] Production frontend build (`tsc -b && vite build`) passes with **0 errors**.
- [x] Live Vercel deployment (`https://cedula-sigma.vercel.app`) serves `COOP: same-origin` and `COEP: require-corp` headers with self-hosted `@fontsource` fonts and automatic multi-RPC `fallback()` failover (`bsc-testnet.bnbchain.org` + `bsc-prebsc-dataseed.bnbchain.org` + `publicnode`).
- [x] Zero unsolicited EIP-712 wallet popups on page load (`useHasPermit` gating verified).
- [x] Submission kit (`docs/SUBMISSION_KIT.md`) and `README.md` fully synchronized with the live UI and Series #1–#3 on-chain artifacts.
