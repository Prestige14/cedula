# AGENTS.md — Cedula Engineering Harness (Zama FHEVM v0.14 · BSC Testnet)

**Cedula** is an institutional confidential primary issuance & overnight repo desk for on-chain RWA commercial paper and sovereign discount notes on **BNB Smart Chain Testnet (Chain ID `97`)**, powered by **Zama Protocol (FHEVM v0.14)** and **ERC-7984**.

Before writing any Solidity or TypeScript code, load the local workspace skills in `.agents/skills/`:
1. `zama-protocol` (always load first)
2. `zama-solidity` (before touching `contracts/` or `test/`)
3. `zama-typescript` (before touching `frontend/` or `scripts/`)

And consult the grounded specifications in this repo:
- `SPEC.md` — End-to-end architecture, contract interfaces, and HCU budget proof.
- `docs/TREASURY_AND_REPO_RULES.md` — **Metode Terbukti**: 31 CFR Part 356 US Treasury single-price auction math, 35% cap, GMRA Actual/360 Repo formulas, and Golden Test Vector.
- `docs/ZAMA_V014_REFERENCE.md` — **Anti-Instruksi Basi**: Zama v0.14 doc index, BSC Testnet addresses, Hardhat 3 ESM setup, and deprecated API ban list.
- `docs/UI_TASTE_AND_VERIFICATION.md` — **Extract Taste & Bukti Konkret**: Official US Treasury Results press release layout, institutional UI design tokens, and mandatory proof artifacts.

---

## 1. Hard Technical Invariants (Blind-Tested Bug Prevention)

Only rules proven to prevent silent exploits, compiler failures, or runtime reverts on FHEVM v0.14 are listed here:

1. **NEVER ignore `ERC7984.confidentialTransferFrom` return values (Zero-Balance Exploit):**
   - `ERC7984` transfers **do not revert** when a sender's encrypted balance is insufficient—they silently transfer an encrypted `0` and return `euint64 transferred`.
   - Always capture `euint64 actualPaid = paymentToken.confidentialTransferFrom(msg.sender, address(this), requestedAmount);` and credit **`actualPaid`**, never `requestedAmount`.
2. **Import encrypted inputs ONLY in the target contract (`SenderNotAllowedToUseHandle`):**
   - `FHE.fromExternal(extInput, inputProof)` binds cryptographically to `(address(this), msg.sender)`. Never forward `(extInput, inputProof)` to an `ERC7984` token contract.
   - Correct pattern: import `euint64 amount = FHE.fromExternal(extAmount, inputProof)` inside `CedulaDesk`, call `FHE.allowTransient(amount, address(paymentToken))`, then call the handle overload `paymentToken.confidentialTransferFrom(msg.sender, address(this), amount)`.
   - Note (v0.14 breaking change): `FHE.fromExternal` no longer auto-grants transient allowance to `msg.sender`. Grant explicitly if needed.
3. **Re-authorize EVERY updated ciphertext handle (`ACLNotAllowed`):**
   - Every FHE arithmetic/selection call (`FHE.add`, `FHE.sub`, `FHE.min`, `FHE.select`, `FHE.mulDiv`) produces a **brand-new handle** with empty persistent ACL.
   - Whenever you overwrite a stored `euint*` state variable, immediately call `FHE.allowThis(newVal)` (and `FHE.allow(newVal, user)` if the user must decrypt it off-chain). `FHE.allowTransient` is NOT sufficient for off-chain user decryption.
4. **NEVER sort encrypted arrays or divide by an encrypted denominator:**
   - `FHE.div(a, b)` and `FHE.mulDiv(a, b, c)` require a **plaintext divisor** (`uint64`). Dividing by an encrypted `euint64` does not exist.
   - Sorting `N` encrypted bids (`O(N^2)`) blows past `BNB_HCU_LIMIT` (`20,000,000` HCU/tx, `5,000,000` HCU depth).
   - **Mandatory mechanism**: Discretize yields into **`T = 16` fixed yield-tick buckets** (e.g., `4.25%`–`5.00%` in `5 bps` steps, indexed `0..15` via `euint8`). Reveal **only aggregate bucket totals** after auction close via `FHE.makePubliclyDecryptable` + `FHE.checkSignatures`, compute `stopOutTick` and `allottedAtHighBps` in plaintext (`31 CFR § 356.20`), and settle marginal fills using `FHE.mulDiv(userTickBid, allottedAtHighBps, 10_000)`.
5. **Uniform Settlement Call Graph (Zero Winner/Loser Metadata Leak):**
   - In `settleTender`, execute the exact same external calls for every bidder (both `cBOND` mint and `cUSDC` refund transfer, using encrypted `0` when a leg has zero value). Never branch `if` on whether a user won or lost.
6. **Public Reveal Replay & Handle Order Protection:**
   - `FHE.checkSignatures(storedHandles, abiEncodedCleartexts, decryptionProof)` does **not** prevent replay on its own and requires handles in the exact deterministic order passed to `sdk.decryption.decryptPublicValues`. Always verify against **contract-stored handles** (never caller-supplied handles) and advance the auction phase enum (`Closed -> Finalized`) before state mutations.
7. **ERC-7984 Operator Prerequisite & Units:**
   - `ERC7984` has **no `approve()`**. Holders must authorize `CedulaDesk` via `token.setOperator(cedulaDeskAddress, uint48(expiryUnixSeconds))` before calling functions that pull `cUSDC` or `cBOND`.
   - Token amounts use `euint64` with **6 decimals** (`1_000_000 = $1.00`, matching Zama's `cUSDCMock` on BSC Testnet).
8. **BSC Testnet RPC & Frontend Wallet Popup Gate:**
   - Do **not** use port `:8545` BSC Testnet endpoints (`data-seed-prebsc-1-s1.binance.org:8545` times out behind common firewalls); use HTTPS port 443 (`https://bsc-testnet-rpc.publicnode.com`).
   - In React (`@zama-fhe/react-sdk`), **never** mount `useConfidentialBalance` or `useDecryptValues` unconditionally on page load—always wrap inside a `DecryptGate` checking `useHasPermit` so EIP-712 permit signing happens only on explicit user click.

---

## 2. Anti-Stale Zama v0.14 Ban List (HARD PROHIBITIONS)

| BANNED (Deprecated / Broken) | MANDATORY REPLACEMENT (Zama v0.14 + SDK v3.10+) |
| :--- | :--- |
| `import "fhevm/lib/TFHE.sol"` / `TFHE.*` | `import { FHE, euint64, euint8, ebool, externalEuint64, externalEuint8 } from "@fhevm/solidity/lib/FHE.sol";` |
| `SepoliaZamaFHEVMConfig` / `SepoliaConfig` | `import { ZamaBscConfig } from "@fhevm/solidity/config/ZamaConfig.sol";` (or `ZamaMultiChainConfig`) |
| `einput` + `TFHE.asEuint64(einput, bytes)` | `externalEuint64` + `FHE.fromExternal(extVal, inputProof)` |
| `GatewayCaller` / `FHE.requestDecryption` callback | 3-step self-relaying reveal: `FHE.makePubliclyDecryptable` → `sdk.decryption.decryptPublicValues` → `FHE.checkSignatures` |
| `@zama-fhe/relayer-sdk` / `fhevmjs` / `createInstance()` | `@zama-fhe/sdk` (`^3.10.0`) + `@zama-fhe/react-sdk` (`^3.10.0`) using `bscTestnet` from `@zama-fhe/sdk/chains` + `web()` / `node()` |
| `@fhevm/hardhat-plugin` (v0.4 Hardhat 2) / `hre.fhevm` | Hardhat 3 ESM (`"type": "module"`) + `@fhevm/hardhat-plugin-v3@^0.14.1` (`const { fhevm, viem } = await network.create()`) |
| Bare `npm i @fhevm/solidity` (installs `0.13.x`) | Explicit `@fhevm/solidity@^0.14.9` + npm `"overrides"` for `@openzeppelin/confidential-contracts` (never `--legacy-peer-deps`) |
| `ERC20.approve` / `allowance` on confidential tokens | `IERC7984.setOperator(operator, uint48 until)` + `isOperator(holder, operator)` |

---

## 3. Mandatory 3-Stream Sequential Workflow (Do NOT Build All Layers in 1 Prompt)

Execute the build strictly one stream at a time. **Stop and verify each stream's concrete proof artifacts before starting the next stream.**

### Stream 1 — Confidential Contracts & Deterministic Mathematical Verification
- **Scope:** Set up Hardhat 3 ESM + `@fhevm/solidity@^0.14.9` + `@openzeppelin/confidential-contracts`. Implement `CedulaUSD` (faucet-enabled ERC-7984 wrapper/mock compatible with `cUSDCMock`), `CedulaBond` (ERC-7984 zero-coupon discount bond), and `CedulaDesk` (31 CFR Part 356 auction + 35% homomorphic cap + selective auditor disclosure + GMRA overnight repo).
- **Exit Gate (Bukti Konkret #1):** All Hardhat 3 FHEVM tests pass, including:
  1. Exact numerical match against the **Golden Test Vector** in `docs/TREASURY_AND_REPO_RULES.md` (High Rate, Allotted at High %, Price per $100, Discount Surplus Refund, Repo Repurchase Price).
  2. Zero-balance bid exploit test (proving 0 `cUSDC` balance credits `0` bid, not requested amount).
  3. Homomorphic 35% award cap test (proving a 60% whale tender is silently capped to 35% without reverting or leaking bid size).
  4. HCU budget check (`submitCompetitiveTender` < `12,000,000` HCU total and < `2,000,000` HCU depth).

### Stream 2 — BNB Smart Chain Testnet Deployment & Live KMS/Relayer Smoke Proof
- **Scope:** Deploy to BSC Testnet (`chainId: 97`) via Hardhat Ignition / deploy script. Support both Zama's official `cUSDCMock` (`0xbD875FBC6048461f703691793049Da082CeF9e78`) and a 1-click public testnet faucet token so judges never hit balance blockers. Run a Node.js e2e script using `@zama-fhe/sdk` (`bscTestnet` + `node()`).
- **Exit Gate (Bukti Konkret #2):** `deployments/bscTestnet.json` committed with live contract addresses and BscScan Testnet tx hashes proving real FHE encryption, tender submission, KMS public clearing decryption (`FHE.checkSignatures`), settlement, and repo borrow/repay on Chain ID `97`.

### Stream 3 — Institutional Fixed-Income Desk Web UI & HackQuest Submission Package
- **Scope:** Next.js/Vite + `wagmi` + `@zama-fhe/react-sdk` (`web()` transport + COOP/COEP headers for multi-threaded WASM encryption). Follow the institutional typography, monochrome financial layout, and official US Treasury Results Release format in `docs/UI_TASTE_AND_VERIFICATION.md`.
- **Exit Gate (Bukti Konkret #3):** Live production build succeeds (`npm run build`), zero unsolicited wallet popups on load (`DecryptGate` verified), 1-click Judge Faucet + Operator Setup works on BSC Testnet, and README documents the complete Confidentiality Matrix (*what stays encrypted, what becomes public at clearing, and who can decrypt*).
