# Cedula — HackQuest & Zama Submission Kit

Submission target: **BNB Privacy Hackathon (HackQuest) — Zama: Confidential Onchain Finance ($10,000 cUSDT)**  
Live Network: **BNB Smart Chain Testnet (Chain ID `97`)**  
Live Web App: **https://cedula-sigma.vercel.app**  
GitHub Codebase: **https://github.com/Prestige14/cedula**

---

## 1. <= 3-Minute Video Demo & Pitch Script (`2:50` Total)

Aligned directly with the **5 Official Zama Judging Criteria**:
1. **Use case** — What becomes possible when fixed-income issuance stays confidential
2. **Confidentiality design** — What stays encrypted forever vs KMS aggregate clearing & 3-wallet ACL separation
3. **Functionality** — Full lifecycle live on BNB Smart Chain Testnet (`cUSDCMock`, Auction, KMS Clearing, Repo, Maturity)
4. **User experience** — Clean editorial fixed-income interface with zero unsolicited wallet popups
5. **Mainnet readiness** — Tested 31 CFR Part 356 math, HCU budget headroom, verified contracts, and production path

---

### `[0:00 – 0:30]` Hook & Real-World Use Case (Criterion #1: Why FHE?)
> **Visual:** Open **https://cedula-sigma.vercel.app** on **Series #3 (`CDL-13W-27C`, `Open`)** showing the open editorial canvas, 3 single-line KPIs (`$1,000,000` · `4.25%–5.00%`), interactive 16-column discount spectrum chart, and sticky `Rate Schedule` table.  
> **Narration:**  
> "Every week, trillions of dollars in short-term Treasury bills, commercial paper, and overnight repo clear inside opaque off-chain silos. Put that primary debt auction on a transparent blockchain and it breaks immediately: rival dealers read the live order book, snipe one basis point below the stop-out rate, expose whale demand under the 35% statutory cap, and broadcast cash distress whenever they tap overnight financing.  
> **Cedula** brings institutional single-price fixed-income issuance (`31 CFR Part 356`) and confidential post-settlement repo onto **BNB Smart Chain Testnet** using **Zama FHEVM v0.14** and **ERC-7984**."

### `[0:30 – 1:05]` Confidentiality Design & 35% Homomorphic Cap (Criterion #2: Design)
> **Visual:** Click across columns in the 16-column discount spectrum chart (`+$1,188 / $100k` at `4.70%`), highlight the `Competitive` order slip on the right, then briefly show the **Confidentiality Design Matrix** in `README.md`.  
> **Narration:**  
> "When a primary dealer selects a discount rate and submits a bid, Cedula encrypts **both their rate and dollar amount** inside one shared ZK input proof (`euint8` + `euint64`). Instead of sorting encrypted arrays—which explodes FHE gas—we discretize rates into 16 fixed 5-basis-point increments and accumulate demand obliviously.  
> Any dealer attempting to exceed the **35% Statutory Maximum Award Rule** is silently capped homomorphically on-chain via `FHE.min`, with excess `cUSDC` refunded immediately—without reverting or leaking bid size. Even during settlement and repo repayment, every participant executes a uniform ERC-7984 call graph so winners, losers, and borrowers are indistinguishable on-chain."

### `[1:05 – 1:55]` Full Live BSC Testnet Lifecycle & KMS Clearing Proof (Criterion #3: Functionality)
> **Visual:** Open the **`Convert`** modal (`Shield USDC → cUSDC` / `Unshield cUSDC → USDC`) or click **`Get Test cUSDC`**, submit a sealed bid on **`CDL-13W-27C` (`Open`)**, then switch to **`CDL-13W-27A` (`Settled · 4.45%`)** showing the **Cleared Demand Distribution** chart, **`Official Results`** (`View proof` BscScan tx), **`Maturity Redemption (1:1 Par)`**, and the **`Overnight Financing`** tab.  
> **Narration:**  
> "Everything runs live on **BNB Smart Chain Testnet** using Zama's official ERC-7984 `cUSDCMock` wrapper and `@zama-fhe/sdk` v3.10. Dealers can shield and unshield `USDC ↔ cUSDC` at 1:1, authorize trading access, and submit sealed competitive or non-competitive tenders.  
> Switching to **Series #1 (`CDL-13W-27A`)**, you can inspect a live auction cleared via real Zama Testnet KMS threshold signatures (`FHE.checkSignatures`): only the 17 aggregate demand totals were decrypted to publish an official Treasury-style clearing announcement—Stop-Out `4.450%`, Issue Price `$98.88`, and **`0` individual bids disclosed**. Settled note holders can finance positions in **Overnight Financing** under Actual/360 haircut terms, trigger permissionless overdue collateral liquidation, and redeem 1:1 at maturity."

### `[1:55 – 2:25]` Editorial UX & 3-Wallet Selective Regulatory Disclosure (Criterion #4: UX)
> **Visual:** Show zero wallet popups on page load → navigate to **`Compliance`** on **`CDL-13W-27C`** showing green **`Independent auditor verified — distinct from issuer wallet.`** and pre-filled independent Primary Dealer (`0x1b17…DAE6`) → click **`Verify Bidder Record`**.  
> **Narration:**  
> "We designed Cedula as a calm, human-scale institutional primary issuance platform—open white canvas, tabular monospace numerals, sticky rate schedules, and zero unsolicited EIP-712 signature popups on page load.  
> On **Series #3 (`CDL-13W-27C`)**, Issuer (`0x9cc7…20f5`), Compliance Auditor (`0x5f6C…eF05`), and Primary Dealer (`0x1b17…DAE6`) run on three distinct wallets. On live BSC Testnet, when the Desk Owner attempts to decrypt the dealer's `$450k` whale bid, Zama KMS cryptographically rejects it—while the independent Auditor verifies that the bid was automatically capped to `$350,000` (35%) without exposing the order book to competitors."

### `[2:25 – 2:50]` Mainnet Readiness, HCU Headroom & Closing (Criterion #5: Production)
> **Visual:** Expand **`Mainnet Readiness & On-Chain Proofs`** at the bottom of `Compliance` showing the 4-item **Path to Mainnet**, dynamic per-series BscScan proof links, and verified Sourcify contract source.  
> **Narration:**  
> "Every contract function fits well inside BSC Testnet HCU limits—`submitCompetitiveTender` uses `5.94M` HCU and `943k` depth against the `20M / 5M` ceiling—and `CedulaDesk.sol` compiles to `23,332 bytes` under EIP-170. All 6 Hardhat 3 tests match our 31 CFR Part 356 Golden Vector to **zero base-unit discrepancy**, with verified contract source and live multi-RPC failover.  
> **Cedula** — confidential fixed-income primary markets on BNB Chain, powered by Zama FHEVM."

---

## 2. HackQuest Project Submission Form Copy (Ready to Paste)

- **Project Name:** `Cedula`
- **Tagline:** `Confidential Primary Debt Issuance (31 CFR Part 356 Single-Price Auctions) & Post-Settlement Overnight Repo on BNB Chain with Zama FHEVM v0.14 & ERC-7984.`
- **Track:** `Zama — Confidential Onchain Finance`
- **Live Demo URL:** `https://cedula-sigma.vercel.app`
- **GitHub Repository:** `https://github.com/Prestige14/cedula`
- **Short Summary:**  
  Cedula brings institutional US Treasury-style single-price discount note auctions (`31 CFR Part 356`) and ICMA GMRA Actual/360 overnight repo onto BNB Smart Chain Testnet using Zama FHEVM v0.14 and ERC-7984. Primary dealers submit double-encrypted competitive bids (`euint8` rate + `euint64` par) while the contract enforces the 35% statutory concentration cap homomorphically (`FHE.min`), verifies post-close aggregate clearing via KMS threshold signatures (`FHE.checkSignatures`), settles allocations through a uniform zero-leakage call graph, and grants selective regulatory audit access (`FHE.allow`) to an independent compliance auditor (`Issuer ≠ Auditor ≠ Dealer` verified live on BSC Testnet).

---

## 3. X (Twitter) Thread Draft

**1/6**  
Introducing **Cedula** — confidential fixed-income primary issuance & post-settlement overnight financing on **BNB Smart Chain Testnet**, built with **Zama FHEVM v0.14** and **ERC-7984**.

Transparent blockchains break bond auctions (bid sniping, 35% whale cap leaks, repo stigma). Cedula fixes all three cryptographically.

**2/6**  
What stays encrypted forever on-chain?
- Individual competitive bid rate (`euint8` across 16 fixed 5-bps increments)
- Order par size (`euint64`, 6 decimals)
- Whether a whale hit the **35% statutory award cap** (`31 CFR § 356.22` via `FHE.min`)
- Note allocations, refunds, and overnight repo collateral

Only post-close aggregate demand totals decrypt publicly via KMS proof (`FHE.checkSignatures`).

**3/6**  
Live **3-Wallet Role Separation Proof** on BSC Testnet (`Series #3 · CDL-13W-27C`):
- Issuer / Owner: `0x9cc7…20f5`
- Independent Auditor: `0x5f6C…eF05`
- Primary Dealer: `0x1b17…DAE6` (submitted `$450k` whale bid → homomorphically capped to `$350k`)
- Result: Desk Owner decryption attempt **REJECTED** by Zama KMS ACL; Independent Auditor **AUTHORIZED**!

**4/6**  
Full lifecycle live on **BNB Smart Chain Testnet (Chain ID 97)**:
- `CedulaDesk`: `0xc2d6e68b3c57bc141f77b777f8af648f31c001f7`
- Official Zama `cUSDCMock` (`Shield / Unshield` 1:1): `0xbD875FBC6048461f703691793049Da082CeF9e78`
- `CDL-13W-27A` (`Settled · 4.450%` via KMS): `0x935b1ebb8df3111325ede567b18df99b7346dde4`
- `CDL-13W-27C` (`Open`, independent auditor): `0xb293f7b62af6bc98ba93dc9697fd9013cd48b061`

**5/6**  
Mainnet-ready engineering discipline:
- `6/6` Hardhat 3 tests matching US Treasury `31 CFR Part 356` Golden Vector to **0 base-unit discrepancy**
- `submitCompetitiveTender` at `5.94M` HCU / `943k` depth (well inside `20M / 5M` limits)
- `CedulaDesk.sol` runtime at `23,332 / 24,576 bytes` (EIP-170 compliant)
- Multi-RPC automatic failover + zero unsolicited EIP-712 wallet popups

**6/6**  
Test Cedula in 60 seconds:
1. Open https://cedula-sigma.vercel.app & connect on BNB Testnet (`97`)
2. Click **Get Test cUSDC** (or **Convert** to shield/unshield `USDC ↔ cUSDC`)
3. Pick a rate column on `CDL-13W-27C` & click **Submit Sealed Bid**
4. Inspect KMS-verified results on `CDL-13W-27A` or test selective disclosure in **Compliance**

Built for the **BNB Privacy Hackathon** · @zama_fhe @BNBCHAIN #FHEVM #ERC7984
GitHub: https://github.com/Prestige14/cedula
