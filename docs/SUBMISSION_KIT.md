# Cedula — HackQuest & Zama Submission Kit

Submission target: **BNB Privacy Hackathon (HackQuest) — Zama: Confidential Onchain Finance ($10,000 cUSDT)**  
Live Network: **BNB Smart Chain Testnet (Chain ID `97`)**  
Live Web App: **https://cedula-sigma.vercel.app**  
GitHub Codebase: **https://github.com/Prestige14/cedula**

---

## 1. <= 3-Minute Video Demo & Pitch Script (`2:50` Total)

Aligned directly with the **5 Zama Judging Criteria**:
1. Use case & why FHE is essential
2. Confidentiality design & ACL selective disclosure
3. Live BSC Testnet functionality & KMS proofs
4. Institutional UX & frictionless onboarding
5. Mainnet readiness & HCU budget discipline

---

### `[0:00 – 0:30]` Hook & Real-World Use Case (Criterion #1: Why FHE?)
> **Visual:** Show **Cedula** Series #2 (`CDL-13W-27B`, `OPEN`) 16-tick yield ladder with every row showing `[SEALED · euint64]`.  
> **Narration:**  
> "Every week, trillions of dollars in short-term Treasury bills, commercial paper, and overnight repo clear inside opaque off-chain silos. Put that primary auction on a public blockchain and it breaks immediately: rival dealers read the live order book, snipe one basis point below the stop-out yield, expose whale demand under the 35% cap, and broadcast cash distress whenever they tap overnight repo.  
> **Cedula** brings institutional single-price fixed-income issuance (`31 CFR Part 356`) and overnight GMRA repo onto **BNB Smart Chain Testnet** using **Zama FHEVM v0.14** and **ERC-7984**."

### `[0:30 – 1:05]` Confidentiality Design & 35% Homomorphic Cap (Criterion #2: Design)
> **Visual:** Highlight the Yield Ladder + `Competitive` tab showing `euint8 tick + euint64 par` encryption + switch briefly to the **Confidentiality Design Matrix** in `README.md`.  
> **Narration:**  
> "When a dealer clicks a yield tick and submits a tender, Cedula encrypts **both their yield rate and dollar size** inside one shared ZK proof (`euint8` + `euint64`). Instead of sorting encrypted arrays—which explodes FHE compute costs—we discretize yields into 16 fixed ticks and accumulate demand obliviously.  
> Any single dealer trying to exceed the **35% Statutory Maximum Award Rule** is silently capped homomorphically with `FHE.min`, and excess `cUSDC` is returned immediately—without reverting or leaking bid size. Even during settlement, every bidder runs the exact same external call graph (`cBOND` mint + `cUSDC` refund) so winners and losers look identical on-chain."

### `[1:05 – 1:55]` Live BSC Testnet End-to-End Flow & KMS Clearing Proof (Criterion #3: Functionality)
> **Visual:** Click through Top Readiness Strip (**Mint $1M + Shield to official `cUSDCMock`** → **Authorize Operator**), submit a live sealed bid on **Series #2 (`OPEN`)**, then switch to **Series #1 (`CDL-13W-27A`, `FINALIZED`)** showing the **Official Single-Price Auction Results** sheet and BscScan Testnet tx link.  
> **Narration:**  
> "Everything runs live on **BSC Testnet** using Zama's **official `cUSDCMock`** ERC-7984 wrapper. With one click, judges mint and shield `$1,000,000`, set ERC-7984 operators, and submit sealed bids.  
> On **Series #1**, you can see a live end-to-end clearing verified by real Zama Testnet KMS threshold signatures (`FHE.checkSignatures`): only the 17 aggregate totals were publicly decrypted to publish an official US Treasury-style Results Release—Stop-Out `4.450%`, Price per `$100` `98.875139`, Investment Rate `4.563%`, and **`0` individual bids revealed**. We then settled `400,000 cBOND` with a `$4,499.444` discount refund, pledged `200,000 cBOND` into a 1-day GMRA Actual/360 repo (`2%` haircut, `4.80%` rate), decrypted the exact `$25.839369` overnight interest, and repaid the repo cleanly."

### `[1:55 – 2:25]` Institutional UX, `DecryptGate` & Auditor Selective Disclosure (Criterion #4: UX)
> **Visual:** Show zero wallet popups on fresh page load → click **`Sign Permit`** (`DecryptGate`) → switch to **`Auditor / Issuer`** tab and click **`Use Live Smoke Dealer`** → **`Decrypt Dealer Compliance Record`** (`[35% Cap Compliant]`).  
> **Narration:**  
> "We built Cedula to look and feel like an authentic Tradeweb / US Treasury execution desk—warm paper canvas, hairline borders, and monospace tabular numerals. Crucially, our **`DecryptGate`** checks `useHasPermit` before mounting any decryption query, so **zero unsolicited EIP-712 popups** appear on page load.  
> And in the **Compliance Auditor View**, a designated regulator with selective `FHE.allow` ACL access can verify 35% statutory cap compliance on-chain—while rival dealers are cryptographically rejected."

### `[2:25 – 2:50]` Mainnet Readiness, HCU Headroom & Closing (Criterion #5: Production)
> **Visual:** Briefly display `README.md` HCU table (`5.94M` vs `20M` limit; `943k` vs `5M` depth) and `deployments/bscTestnet.json` contract addresses.  
> **Narration:**  
> "Every function is engineered within strict BSC Testnet HCU budgets: `submitCompetitiveTender` uses `5.94M` total HCU and just `943k` depth—less than a fifth of the `5M` depth cap—and single-step scalar repo valuation cuts HCU depth in half. All 6 Gate 1 Hardhat 3 tests match our 31 CFR Part 356 Golden Vector to **zero base-unit discrepancy**, and all live proofs are linked on BscScan Testnet.  
> **Cedula** — confidential fixed-income markets, ready for mainnet on BNB Chain with Zama FHEVM."

---

## 2. X (Twitter) Thread Draft

**1/6**  
Introducing **Cedula** — an institutional confidential primary issuance & overnight repo desk on **BNB Smart Chain Testnet**, powered by **Zama FHEVM v0.14** and **ERC-7984**.

Transparent chains break bond auctions (bid sniping, whale cap leaks, repo stigma). Cedula fixes all three cryptographically.

**2/6**  
What stays encrypted forever on-chain?
- Individual competitive yield tick (`euint8`, 16 fixed ticks)
- Tender par size (`euint64`, 6 dec)
- Whether a bidder hit the **35% statutory award cap** (`31 CFR § 356.22` via `FHE.min`)
- Every dealer's `cBOND` allocation, `cUSDC` refund, and GMRA repo collateral

Only post-close aggregate tick totals decrypt via KMS proof (`FHE.checkSignatures`).

**3/6**  
Engineering highlights (verified with 0 base-unit discrepancy vs US Treasury 31 CFR Part 356 math):
- **Single-proof double encryption:** `euint8` tick + `euint64` par
- **Zero-balance exploit proof:** credits `actualPaid` returned by `ERC7984.confidentialTransferFrom`
- **Uniform settlement call graph:** hides win/loss status
- **HCU budget discipline:** `submitCompetitiveTender` at `5.94M` HCU / `943k` depth (well below `20M` / `5M`)

**4/6**  
Live on **BNB Smart Chain Testnet (Chain ID 97)** using Zama's official `cUSDCMock`:
- `CedulaDesk`: `0xc2d6e68b3c57bc141f77b777f8af648f31c001f7`
- `cUSDCMock`: `0xbD875FBC6048461f703691793049Da082CeF9e78`
- Series #1 (`CDL-13W-27A`, Finalized via live KMS): `0x935b1ebb8df3111325ede567b18df99b7346dde4`
- Series #2 (`CDL-13W-27B`, Open for bids): `0x14b2c463438f57c2c70fb3397bb8342f41fd0802`

**5/6**  
Full live KMS proof on BSC Testnet:
- `finalizeClearing` (`FHE.checkSignatures`): https://testnet.bscscan.com/tx/0x77d38b0f77a26ff33eacb30f621b3443add254c65dfd16a41bd14d5576de3104
- `settleTender` (`400k cBOND`, `$4,499.444` refund): https://testnet.bscscan.com/tx/0xdb1f393dac293843077084d2f897054eac48ce5d0a96f3e6f58f06ff2bdb07d1
- `openRepo` (`200k cBOND`, 1d Act/360): https://testnet.bscscan.com/tx/0x5fbbc620e03c5601b2a8628e3e41cba242bf1e6c352116a401aa27c879d73edd
- `repayRepo` (`400k cBOND` restored): https://testnet.bscscan.com/tx/0xc046479e8c99aac5c95756ae3e247f949f3b06078a03010c79707f6b655c3f43

**6/6**  
Judges can test Cedula in under 60 seconds:
1. Connect wallet on BSC Testnet (`97`)
2. Click **Mint $1M** (mints `USDCMock` + shields into official `cUSDCMock`)
3. Click **Authorize** (`ERC-7984 setOperator`)
4. Submit a sealed competitive bid on Series #2 or inspect the verified Treasury Results sheet on Series #1 — zero wallet popup spam thanks to `DecryptGate`.

Built for the **BNB Privacy Hackathon** · @zama_fhe @BNBCHAIN #FHEVM #PrivacyOnchain
- Live Desk: https://cedula-sigma.vercel.app
- GitHub: https://github.com/Prestige14/cedula
