# Anti-Instruksi Basi — Zama Protocol v0.14 & Zama SDK v3.10+ Reference (BSC Testnet)

> **Source of Truth Snapshot:** Verified December 25, 2026 against `https://docs.zama.org/protocol/llms.txt` and `https://registry.zama.org/tokenlist/bsc_testnet.tokenlist.json`.
> **Rule:** Never code from stale 2024–early 2026 LLM memory. Skip any doc URL containing `/v0.11/` or `/v0.12/`. Always check installed `.d.ts` files in `node_modules/` and the live `.md` mirrors below.

---

## 1. Authoritative Documentation Index (Append `.md` to Fetch Raw Markdown)

- **Global Protocol Index:** `https://docs.zama.org/protocol/llms.txt`
- **Zama SDK Index:** `https://docs.zama.org/protocol/sdk/llms.txt` (or `https://raw.githubusercontent.com/zama-ai/sdk/main/llms.txt`)
- **Hardhat 3 Installation (v0.14):** `https://docs.zama.org/protocol/solidity-guides/hardhat/installation.md`
- **Hardhat 3 Testing (`network.create()`):** `https://docs.zama.org/protocol/solidity-guides/hardhat/guides/write-tests.md`
- **Public Network Deployment (Ignition):** `https://docs.zama.org/protocol/solidity-guides/hardhat/guides/deploy-to-a-public-network.md`
- **Network Config (`ZamaBscConfig`):** `https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/configure.md`
- **FHE Core Operations (`FHE.mulDiv`, `FHE.min`, `FHE.select`):** `https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/api-reference/core-functions.md`
- **ACL & User Decryption Delegation:** `https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/user-decryption.md` & `.../acl/delegation.md`
- **3-Step Public Decryption (`FHE.makePubliclyDecryptable` + `FHE.checkSignatures`):** `https://docs.zama.org/protocol/solidity-guides/confidential-smart-contracts/public-decryption.md`
- **HCU Limits & Per-Operation Cost Table:** `https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/hcu.md` & `.../costs.md`
- **Confidential ERC-7984 Tokens & Wrappers:** `https://docs.zama.org/protocol/tokens/readme.md` & `.../native-confidential-token.md`
- **TypeScript & React SDK Encrypt/Decrypt:** `https://docs.zama.org/protocol/sdk/guides/encrypt-decrypt.md`
- **SDK Network Presets (`bscTestnet`):** `https://docs.zama.org/protocol/sdk/api-references/sdk/network-presets.md`

---

## 2. Deployed Zama Protocol Addresses on BNB Smart Chain Testnet (Chain ID `97`)

Inheriting `ZamaBscConfig` from `@fhevm/solidity/config/ZamaConfig.sol` wires the core addresses automatically (`confidentialProtocolId() == 10001` on testnets). Reference addresses for verification, ACL delegation, and token integration:

| Contract | BSC Testnet Address (`chainId: 97`) |
| :--- | :--- |
| `BNB_ACL_HOST` | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| `BNB_FHEVM_EXECUTOR` | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| `BNB_HCU_LIMIT` | `0x7bDfa66E82659de3e47C6bc69E97B82f7142441E` |
| `BNB_INPUT_VERIFIER` | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| `BNB_KMS_VERIFIER` | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |
| `BNB_PROTOCOL_CONFIG` | `0xC320dd3d4e15D8E4c20dff42fE09Aa936A88b3ED` |
| `BNB_CONFIDENTIAL_BRIDGE` | `0x09564bb4558A45422e467050f7a5939468542FcD` |
| `BNB_HANDLE_ALLOWER` | `0x623BaB595de4493e0d3C9E5b18a16dD6C74A95aF` |
| `Wrappers Registry` | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |
| **`cUSDCMock` (ERC-7984, 6 dec)** | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| **`USDCMock` (Underlying ERC-20, 6 dec)** | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` *(Verified via live `eth_call`: `mint(address,uint256)` selector `0x40c10f19` is publicly callable by any EOA—use this + `cUSDCMock` wrap/`useShield` for 1-click Judge Faucet on official Zama registry tokens!)* |

- **BSC Testnet RPC (HTTPS 443 — verified working; port `:8545` endpoints are blocked on local network):** `https://bsc-testnet-rpc.publicnode.com`
- **Block Explorer:** `https://testnet.bscscan.com`
- **Token List JSON:** `https://registry.zama.org/tokenlist/bsc_testnet.tokenlist.json`

---

## 3. Verified Package Setup & Peer-Dependency Override

### A. Contracts Workspace (Hardhat 3 ESM + FHEVM v0.14 + OpenZeppelin Confidential)
- Requires **Node.js 22+** and `"type": "module"` in `package.json`.
- **CRITICAL:** The npm `latest` tag on `@fhevm/solidity` still points to `0.13.x`. Always install `@fhevm/solidity@^0.14.9` explicitly, and use npm `"overrides"` so `@openzeppelin/confidential-contracts` uses the exact same `@fhevm/solidity` instance (never use `--legacy-peer-deps`, which breaks Hardhat 3 peer packages!):

```json
{
  "type": "module",
  "dependencies": {
    "@fhevm/solidity": "^0.14.9",
    "@openzeppelin/confidential-contracts": "^0.5.3",
    "@openzeppelin/contracts": "^5.6.1"
  },
  "devDependencies": {
    "@fhevm/hardhat-plugin-v3": "^0.14.1",
    "@fhevm/sdk": "^0.14.9",
    "@nomicfoundation/hardhat-ignition": "^3.0.0",
    "@nomicfoundation/hardhat-toolbox-viem": "^5.0.0",
    "@types/node": "^22.0.0",
    "hardhat": "^3.0.0",
    "typescript": "^5.8.0",
    "viem": "^2.58.13"
  },
  "overrides": {
    "@openzeppelin/confidential-contracts": {
      "@fhevm/solidity": "$@fhevm/solidity"
    }
  }
}
```
*(Always run `npm view @fhevm/hardhat-plugin-v3@^0.14.1 peerDependencies` right after init to align exact Hardhat 3 / toolbox peer ranges.)*

### B. Hardhat 3 Config & Test Pattern (`hardhat.config.ts`)
- `fhevmPlugin` **must** be added to `plugins: [hardhatToolboxViemPlugin, fhevmPlugin]`—merely importing it leaves `fhevm` `undefined`!
- Hardhat 3 has **no `hre.fhevm`**. Always obtain `{ fhevm, viem }` from `await network.create()`:
```ts
import { network } from "hardhat";

const { fhevm, viem } = await network.create();
const publicClient = await viem.getPublicClient();
const [issuer, alice, bob] = await viem.getWalletClients();
const desk = await viem.deployContract("CedulaDesk", [...args]);

const { externalEuint64, inputProof } = await fhevm.helpers.encryptUint64({
  value: 1_000_000_000_000n, // $1,000,000 (6 decimals)
  contractAddress: desk.address,
  userAddress: alice.account.address,
});
```

### C. Frontend & Off-Chain Scripts (`@zama-fhe/sdk` + `@zama-fhe/react-sdk`)
- Use `@zama-fhe/sdk` (`^3.10.0`, or `@alpha` only if testing v0.14-exclusive wildcard/ERC-1271 user-decrypt endpoints—verify against live BSC Testnet relayer in Stream 2!). **Never** install `@zama-fhe/relayer-sdk` or import `@fhevm/sdk` directly in client apps.
- Browser setup (`React + wagmi` on `bscTestnet` — **no API key needed on testnet**):
```tsx
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet, type FheChain } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";

const cedulaBscTestnet = {
  ...bscTestnet,
  network: "https://bsc-testnet-rpc.publicnode.com",
} as const satisfies FheChain;

const zamaConfig = createZamaConfig({
  chains: [cedulaBscTestnet],
  wagmiConfig,
  relayers: { [cedulaBscTestnet.id]: web() },
});
```
- Enable multi-threaded browser WASM encryption by setting HTTP response headers in Next.js/Vite:
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Embedder-Policy: require-corp`
- Multi-value encryption in 1 shared proof (`euint8` tick + `euint64` par amount):
```ts
const { encryptedValues, inputProof } = await sdk.encrypt({
  values: [
    { value: BigInt(tickIndex), type: "euint8" },
    { value: parAmountBaseUnits, type: "euint64" },
  ],
  contractAddress: cedulaDeskAddress,
  userAddress,
});
// encryptedValues[0] -> externalEuint8, encryptedValues[1] -> externalEuint64
```
- Off-chain public decryption for `finalizeClearing`:
```ts
const { clearValues, decryptionProof, abiEncodedClearValues } =
  await sdk.decryption.decryptPublicValues(clearingHandles);
```
