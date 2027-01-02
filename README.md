# Cedula

**Institutional Confidential Primary Issuance & Overnight Repo Desk on BNB Smart Chain**  
Built for the **BNB Privacy Hackathon (HackQuest) — Zama: Confidential Onchain Finance** using **Zama Protocol (FHEVM v0.14)** and **ERC-7984**.

- **Live Institutional Web Desk:** [https://cedula-sigma.vercel.app](https://cedula-sigma.vercel.app)
- **GitHub Repository:** [https://github.com/Prestige14/cedula](https://github.com/Prestige14/cedula)
- **Network:** BNB Smart Chain Testnet (`chainId: 97`) · Official Zama `cUSDCMock` Settlement

---

## Why Cedula Exists (Problem & FHE Necessity)

Transparent blockchains break institutional fixed-income primary issuance and overnight money markets in three structural ways:

1. **Bid Shading & Curve Sniping:** Cleartext competitive yield bids allow rival dealers to inspect the live demand curve and snipe 1 bps below the stop-out yield in the final block, raising issuer borrowing costs and leaking dealer liquidity urgency.
2. **Concentration Cap Paradox (`31 CFR § 356.22`):** Real US Treasury auctions cap any single bidder at **35% of the offering amount**. On transparent rails, enforcing this cap exposes whale demand; off-chain, institutions must blindly trust a centralized auctioneer.
3. **Repo Stigma:** Pledging Treasury/commercial paper collateral into an overnight repo facility on a public ledger broadcasts short-term cash distress to competitors.

**How Cedula solves it with Zama FHEVM v0.14 + ERC-7984:**
- Dealers submit **double-encrypted competitive tenders** (`externalEuint8` yield tick + `externalEuint64` par amount) in a **single shared ZK input proof**.
- The smart contract enforces the **35% Maximum Award Rule homomorphically** (`FHE.min`) without revealing bid sizes or whether any dealer hit the cap.
- After auction close, **only the 17 aggregate demand totals** (non-competitive total + 16 fixed yield-tick buckets) are publicly decrypted via KMS threshold proof (`FHE.makePubliclyDecryptable` → `sdk.decryption.decryptPublicValues` → `FHE.checkSignatures`).
- Settlement runs a **uniform external call graph** (every bidder executes both `cBOND.mintConfidential` and `cUSDC.confidentialTransfer`, using encrypted `0` where applicable) so winners and losers are indistinguishable on-chain.
- Holders receive **`cBOND` (ERC-7984 Zero-Coupon Discount Notes)** and can immediately borrow cash via the **Confidential GMRA Actual/360 Overnight/Term Repo Facility** without leaking collateral or borrowing size.

---

## Architecture

```mermaid
flowchart LR
  D["Institutional Dealer"] -- "Encrypt (euint8 tick + euint64 par)" --> DK["CedulaDesk.sol (BSC Testnet 97)"]
  D -- "setOperator + cUSDCMock" --> US["Official cUSDCMock (ERC-7984)"]
  DK -- "pull actualPaid / refund excess" --> US
  DK -- "16 Oblivious Yield Buckets + 35% FHE.min Cap" --> CP["Zama Coprocessor"]
  DK -- "Step 1: makePubliclyDecryptable (17 aggregates)" --> REL["Zama Testnet Relayer & KMS"]
  REL -- "Step 2: clearValues + decryptionProof" --> DK
  DK -- "Step 3: FHE.checkSignatures + 31 CFR § 356.20" --> RES["Official Auction Results Release"]
  DK -- "Uniform mintConfidential / refund" --> BD["CedulaBond.sol (ERC-7984)"]
  BD -- "GMRA Act/360 Haircut Repo" --> DK
  AU["Compliance Auditor"] -. "Selective FHE.allow ACL" .-> DK
```

### Statutory Fixed-Income & Repo Formulas
- **Price per $100 (`31 CFR Part 356, Appendix B`):** $\text{Price} = 100 \times \left(1 - \frac{d \times t}{360}\right)$ (6-decimal integer scale `100_000_000`).
- **Investment Rate (Actual/365 BEY):** $\text{IR} = \frac{100 - P}{P} \times \frac{365}{t}$ (rounded half-up to nearest `0.001%`).
- **Allotted at High Proration (`31 CFR § 356.20(a)(2)`):** ceiling rounded to next `0.01%` (`1` bp on `10_000` scale).
- **35% Statutory Max Competitive Award (`31 CFR § 356.22(b)`):** `maxCompetitiveAward = (offeringAmount * 35) / 100`, enforced homomorphically across split bids.
- **GMRA Repo (`Actual/360`):** $\text{PurchasePrice} = \text{Par} \times \frac{P}{100} \times (1 - H)$ computed via a **single combined scalar `FHE.mulDiv`** (cutting HCU depth by `1.92M`), and $\text{RepurchasePrice} = \text{PurchasePrice} + \text{PurchasePrice} \times R_{\text{repo}} \times \frac{\text{days}}{360}$.

---

## Confidentiality Design Matrix

| Data Element | On-Chain Type | During Bidding | After Clearing | Who Can Decrypt? |
| :--- | :--- | :--- | :--- | :--- |
| Offering terms (Series, Par, Term Days, Tick Grid, Deadlines) | Plaintext (`uint64`, `uint16`) | Public | Public | Everyone |
| Dealer wallet address & submission timestamp | Plaintext (`address`) | Public | Public | Everyone |
| Individual competitive **Bid Yield Tick** | `euint8` (`0..15`) | **Encrypted** | **Encrypted Forever** | Bidder + Designated `auditor` (`FHE.allow`) |
| Individual **Tender Par Amount** (Comp & Non-Comp) | `euint64` (6 dec) | **Encrypted** | **Encrypted Forever** | Bidder + Designated `auditor` |
| Whether a dealer hit the **35% Statutory Cap** | `euint64` (`FHE.min`) | **Encrypted** | **Encrypted Forever** | Bidder + Designated `auditor` |
| Aggregate demand (`nonCompTotal` + `bucketDemand[0..15]`) | `euint64` → KMS proof | **Encrypted** | **Public (KMS-verified)** | Everyone, *only after close* via `FHE.checkSignatures` |
| Stop-Out High Rate, Price/$100, Allotted at High %, Bid-to-Cover | Plaintext | Not computed | **Public** | Everyone (official clearing press release) |
| Individual `cBOND` allocation & `cUSDC` discount/losing refund | `euint64` (`ERC-7984`) | N/A | **Encrypted Forever** | Bidder + Designated `auditor` (uniform call graph) |
| Repo collateral (`cBOND`), purchase cash, repurchase debt (`cUSDC`) | `euint64` (`ERC-7984`) | **Encrypted** | **Encrypted Forever** | Repo Borrower + Designated `auditor` |

---

## Gate 1 Proofs — Hardhat 3 Local Verification (`6/6 Passing`)

- **Golden Test Vector (91-day `$10,000,000` Offering, 0 base-unit discrepancy):**
  - High Rate: `4.550%` (Tick `6`) · Low Rate: `4.350%` · Median Rate: `4.450%` · Allotted at High: `62.50%`
  - Discount / `$100`: `$1.150138` · Price / `$100`: `$98.849862` · Investment Rate: `4.667%` · Bid-to-Cover: `1.45x` (`$14.5M` post-cap valid book / `$10M` accepted)
  - Settlements: Fund A (`1,000,000 cBOND`, `$11,501.38` refund), Dealer B (`3,000,000 cBOND`, `$34,504.14` refund), Whale C (`3,500,000 cBOND` capped from `$5M`, `$1.5M` instant excess + `$40,254.83` discount refund), Dealers D & E (`1,250,000 cBOND` each, `$764,376.725` refund), Hedge Fund F (`0 cBOND`, `$3,000,000` full refund)
  - Overnight Repo (`3M cBOND`, `2.00%` HC, `4.80%` Act/360, `1d`): Purchase `$2,906,185.942800` · Interest `$387.491459` · Repurchase `$2,906,573.434259`
- **Measured HCU Budget (`fhevm.computeTransactionHCU` vs BSC Testnet `20M tx / 5M depth` limits):**

| Function | Global HCU | Max Depth HCU |
| :--- | ---: | ---: |
| `submitNonCompetitiveTender` | `1,484,064` | `888,000` |
| `submitCompetitiveTender` (first / initialized whale cap) | `3,351,096` / `5,943,096` | `943,000` |
| `requestClearingReveal` / `finalizeClearing` | `0` | `0` |
| `settleTender` | `6,148,096` | `4,535,000` |
| `openRepo` (1d overnight) | `6,348,160` | `4,418,000` |
| `repayRepo` | `2,509,128` | `945,000` |

- **Negative & Security Suites Verified:** zero-balance ERC-7984 bid exploit blocked, split-whale 35% cap enforced across transactions, out-of-range tick (`>= 16`) rejected with full refund, rival dealer ACL decrypt rejection vs auditor success, KMS cleartext tamper & replay reverts, underfunded repo recovery, post-maturity liquidation, and 1:1 maturity par redemption.

---

## Gate 2 Proofs — Live BSC Testnet Deployment & KMS/Relayer Smoke Proof

Verified on **BNB Smart Chain Testnet (`chainId: 97`)** with `@zama-fhe/sdk@3.10.0` (`https://relayer.testnet.zama.org`). Full record: [`deployments/bscTestnet.json`](./deployments/bscTestnet.json).

### Live Contracts
| Contract | Address | Explorer |
| :--- | :--- | :--- |
| **`cUSDCMock` (Official Zama, active settlement)** | `0xbD875FBC6048461f703691793049Da082CeF9e78` | [BscScan](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78) |
| **`USDCMock` (Underlying ERC-20, 6 dec)** | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` | [BscScan](https://testnet.bscscan.com/address/0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC) |
| **`CedulaDesk`** (`23,332 bytes` runtime) | `0xc2d6e68b3c57bc141f77b777f8af648f31c001f7` | [BscScan](https://testnet.bscscan.com/address/0xc2d6e68b3c57bc141f77b777f8af648f31c001f7) · [Sourcify](https://sourcify.dev/server/repo-ui/97/0xc2d6e68b3c57bc141f77b777f8af648f31c001f7) |
| **`CedulaBond` Series #1 (`CDL-13W-27A`, `Finalized`)** | `0x935b1ebb8df3111325ede567b18df99b7346dde4` | [BscScan](https://testnet.bscscan.com/address/0x935b1ebb8df3111325ede567b18df99b7346dde4) · [Sourcify](https://sourcify.dev/server/repo-ui/97/0x935b1ebb8df3111325ede567b18df99b7346dde4) |
| **`CedulaBond` Series #2 (`CDL-13W-27B`, `Open`)** | `0x14b2c463438f57c2c70fb3397bb8342f41fd0802` | [BscScan](https://testnet.bscscan.com/address/0x14b2c463438f57c2c70fb3397bb8342f41fd0802) · [Sourcify](https://sourcify.dev/server/repo-ui/97/0x14b2c463438f57c2c70fb3397bb8342f41fd0802) |
| **`CedulaBond` Series #3 (`CDL-13W-27C`, `Open`, 3-Wallet Separated)** | `0xb293f7b62af6bc98ba93dc9697fd9013cd48b061` | [BscScan](https://testnet.bscscan.com/address/0xb293f7b62af6bc98ba93dc9697fd9013cd48b061) · [Sourcify](https://sourcify.dev/server/repo-ui/97/0xb293f7b62af6bc98ba93dc9697fd9013cd48b061) |
| **`CedulaUSD` (Standby fallback)** | `0xa3d26114fa3ee38b6c358860594381cd4f3e92ad` | [BscScan](https://testnet.bscscan.com/address/0xa3d26114fa3ee38b6c358860594381cd4f3e92ad) · [Sourcify](https://sourcify.dev/server/repo-ui/97/0xa3d26114fa3ee38b6c358860594381cd4f3e92ad) |

### Key End-to-End Smoke Transactions (Series #1)
| Step | Transaction |
| :--- | :--- |
| Deploy `CedulaDesk` | [`0x6ef7…4222`](https://testnet.bscscan.com/tx/0x6ef73c7bd25ab9bcff800e33e7d6dd1a70129aec21370145da7bfda5743e4222) |
| `USDCMock.mint($1M)` | [`0xe53a…3a4a`](https://testnet.bscscan.com/tx/0xe53a4bf6ffe37bc00a99905b3ba8101adfec5476d13056a8475c0e74024a3a4a) |
| `cUSDCMock.shield($1M)` | [`0x3fea…3ca0`](https://testnet.bscscan.com/tx/0x3fea407eaf31de811d95fa8417f129114b001ac36ce0560ffb69dc1966d23ca0) |
| `submitNonCompetitiveTender($100k)` | [`0xba01…d97f`](https://testnet.bscscan.com/tx/0xba01d67eeba290c511f3444cd76554b1609205ba4d5087b1741acc4c0a88d97f) |
| `submitCompetitiveTender(Tick 4, $300k)` | [`0x76b6…93cd`](https://testnet.bscscan.com/tx/0x76b654a9b2e43810ef676cba2c22b988d0e0228ce4374ab83830760422fc93cd) |
| `fundRepoPool($400k)` | [`0x59f9…3dfa`](https://testnet.bscscan.com/tx/0x59f9d31226a3afdae6c20c12a6bbd50a61e362beec7cc2db158979eec6673dfa) |
| `requestClearingReveal` (17 handles) | [`0x95f2…c9f2`](https://testnet.bscscan.com/tx/0x95f23bc1c8163722e72cb8a63f7faa0719832b9e53b0f39b713f87926e88c9f2) |
| `finalizeClearing` (Live KMS `FHE.checkSignatures`) | [`0x77d3…3104`](https://testnet.bscscan.com/tx/0x77d38b0f77a26ff33eacb30f621b3443add254c65dfd16a41bd14d5576de3104) |
| `settleTender` (`400k cBOND`, `$4,499.444` refund) | [`0xdb1f…07d1`](https://testnet.bscscan.com/tx/0xdb1f393dac293843077084d2f897054eac48ce5d0a96f3e6f58f06ff2bdb07d1) |
| `openRepo` (`200k cBOND`, `1d`) | [`0x5fbb…3edd`](https://testnet.bscscan.com/tx/0x5fbbc620e03c5601b2a8628e3e41cba242bf1e6c352116a401aa27c879d73edd) |
| `repayRepo` (`#1`, `400k cBOND` restored) | [`0xc046…3f43`](https://testnet.bscscan.com/tx/0xc046479e8c99aac5c95756ae3e247f949f3b06078a03010c79707f6b655c3f43) |
| `createOffering` Series #2 (`OPEN`) | [`0xc984…34d6`](https://testnet.bscscan.com/tx/0xc984d8682225ebd4462744a24cc4efd9b9622aedcea4584ed01c58ce6f5a34d6) |

### Live 3-Wallet Role Separation & Zama KMS ACL Proof (Series #3 · `CDL-13W-27C`)
Verified via `npm run verify:roles:bsc-testnet` (`scripts/verify-role-separation.ts`):
- **Issuer / Desk Owner:** `0x9cc7FEec13a71fb3D925363A6a8F9f8b039520f5`
- **Independent Compliance Auditor:** `0x5f6CfFe0380D640B43892B3A609139611655eF05`
- **Independent Primary Dealer (Bidder):** `0x1b17f585E3Ad10B0FE67F66E654cCeA24AfdDAE6`

| Step | Proof / Outcome |
| :--- | :--- |
| Deploy `CedulaBond` Series #3 (`CDL-13W-27C`) | [`0x5938…2131`](https://testnet.bscscan.com/tx/0x5938551c8d6cd673015337c78a5bd8382dd6e75628302d3bc088b79b51992131) |
| `createOffering` Series #3 (`auditor = 0x5f6C…eF05`) | [`0x653c…413c`](https://testnet.bscscan.com/tx/0x653c5bad411b6d22073f1bba5f77969552da80999d0f75c9462c8b610f12413c) |
| Primary Dealer `cUSDCMock.shield($1M)` | [`0x91ba…9c89`](https://testnet.bscscan.com/tx/0x91ba29358cab9d5f9b3be8ed793ab700ac9f1e7b757d8e3154b9b27fd0f09c89) |
| Primary Dealer `submitNonCompetitiveTender($150k)` | [`0xa237…7075`](https://testnet.bscscan.com/tx/0xa237e46815c62988e9f5ddb8fab7879ccafd03d35b2e05f167543243649a7075) |
| Primary Dealer `submitCompetitiveTender(4.50%, $450k whale)` | [`0x0a2d…93f7`](https://testnet.bscscan.com/tx/0x0a2d71ebcfb310cb5b07b561af78c835b14682b97064bae74bf1ec3ad64193f7) |
| **Adversarial Check:** Desk Owner tries to decrypt Dealer bid | **REJECTED by Zama KMS ACL** (`not entitled to decrypt`) |
| **Regulatory Audit:** Independent Auditor decrypts Dealer record | **AUTHORIZED** (`$350,000` post-35%-cap competitive, `$150,000` non-comp, `4.50%`) |


---

## Mainnet Readiness & Path to Production

The web desk exposes the full on-chain lifecycle implemented in `CedulaDesk.sol` (zero dead contract paths):
- **ERC-7984 Shield & Unshield (`Convert USDC ↔ cUSDC`):** Modal accessible from the TopBar & wallet menu powered by `@zama-fhe/sdk` `WrappedToken` (`shield()`, two-step `unshield()`, and automatic `getPendingUnshield()` / `resumeUnshield()` recovery).
- **Primary Issuance & Uniform Settlement:** Double-encrypted competitive bidding (`euint8` tick + `euint64` par), non-competitive priority tenders, homomorphic 35% statutory cap (`FHE.min`), KMS aggregate clearing (`FHE.checkSignatures`), and uniform ERC-7984 settlement call graph.
- **Maturity 1:1 Par Redemption:** Post-settlement `redeemAtMaturity` (confidential burn & 1:1 cUSDC payout) plus issuer `fundRedemptionReserve` directly inside the finalized offering's settlement slip.
- **Confidential Overnight/Term Repo & Liquidation:** Embedded `Overnight Financing` tab on finalized offerings supporting `openRepo`, `repayRepo`, `fundRepoPool`, and permissionless `liquidateExpiredRepo` for overdue positions.
- **Dynamic Per-Series Proof Indexing:** `useSeriesProofs` reads live `ClearingFinalized`, `TenderSettled`, `RepoOpened`, and `BondRedeemed` events on-chain for *every* series (not hardcoded to Series #1), with local tx caching and historical Series #1 fallback.

### Production Hardening Checklist (Testnet → Mainnet)
1. **Multisig Role Separation:** Series #3 (`CDL-13W-27C`) demonstrates live cryptographic separation across three distinct wallets (`Issuer 0x9cc7…20f5` ≠ `Auditor 0x5f6C…eF05` ≠ `Primary Dealer 0x1b17…DAE6`), while earlier smoke-test Series #1–#2 retain single-wallet deployer configuration. In production, enforce distinct Gnosis Safe multisigs for **Issuer (`owner`)**, **Independent Compliance Auditor (`auditor`)**, and **Liquidity Pool Admin**.
2. **Canonical Audited ERC-7984 Wrapper:** Replace testnet `cUSDCMock` / `USDCMock` with Zama/issuer-audited mainnet ERC-7984 wrapped fiat-backed stablecoin contracts.
3. **Automated Clearing & Liquidation Keepers:** Schedule keeper bots to call `requestClearingReveal` / `finalizeClearing` upon auction close and `liquidateExpiredRepo` on overdue financing positions.
4. **Bytecode & Mathematical Verification:** `CedulaDesk.sol` runtime bytecode is `23,332 / 24,576 bytes` (below EIP-170 ceiling), with `6/6` Hardhat tests matching the 31 CFR Part 356 Golden Test Vector to **0 base-unit discrepancy** and HCU budgets well inside BSC Testnet limits (`20M tx / 5M depth`).

---

## Quickstart (Local Development)

### 1. Contracts & Gate 1 Tests (Node.js 22+ / Hardhat 3 ESM)
```bash
npm install
npx hardhat compile
npx hardhat test
```

### 2. BSC Testnet Deploy & Live Smoke Proof
Create `.env` with `BSC_TESTNET_PRIVATE_KEY` (funded with `~0.05–0.10 tBNB`):
```bash
npm run deploy:bsc-testnet
npm run smoke:bsc-testnet
```

### 3. Institutional Web UI (`web/`)
```bash
cd web
npm install
npm run dev      # Starts Vite with COOP/COEP headers for multi-threaded WASM FHE
npm run build    # Production build (tsc -b && vite build)
```

### 4. Vercel Deployment
- Import this repository in Vercel.
- Set **Root Directory** to `web`.
- Framework Preset: **Vite** (`npm run build` → `dist`).
- `web/vercel.json` automatically configures `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` headers plus SPA rewrites. Fonts are self-hosted via `@fontsource`, so zero external assets are blocked by COEP.

---

## Repository Structure
- `contracts/` — `CedulaUSD.sol`, `CedulaBond.sol`, `CedulaDesk.sol` (Zama FHEVM v0.14 + `ZamaBscConfig` + ERC-7984)
- `test/` — `CedulaDesk.test.ts` (Golden Test Vector, HCU audit, negative & ACL tests)
- `scripts/` — `deploy-bsc-testnet.ts`, `smoke-bsc-testnet.ts`, `lib/bscTestnetEnv.ts`
- `deployments/` — `bscTestnet.json` (live verified Chain ID `97` proof artifact)
- `web/` — Institutional Fixed-Income Desk frontend (`Vite` + `React` + `wagmi` + `@zama-fhe/react-sdk`)
- `docs/` — `TREASURY_AND_REPO_RULES.md`, `ZAMA_V014_REFERENCE.md`, `UI_TASTE_AND_VERIFICATION.md`, `SUBMISSION_KIT.md`