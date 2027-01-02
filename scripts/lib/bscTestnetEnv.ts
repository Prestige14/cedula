import fs from "node:fs";
import path from "node:path";
import {
  concatHex,
  formatEther,
  keccak256,
  parseEther,
  stringToHex,
  type Abi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

export function loadEnvSafe(): void {
  if (fs.existsSync(".env")) {
    process.loadEnvFile?.(".env");
  }
}

loadEnvSafe();

export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_TESTNET_RPC_URL =
  process.env.BSC_TESTNET_RPC_URL?.trim() ||
  "https://bsc-testnet.bnbchain.org";
export const BSCSCAN_BASE_URL = "https://testnet.bscscan.com";
export const BSCSCAN_TX_BASE = `${BSCSCAN_BASE_URL}/tx/`;
export const BSCSCAN_ADDR_BASE = `${BSCSCAN_BASE_URL}/address/`;

// Official Zama Protocol BSC Testnet token wrapper & underlying ERC-20 (6 decimals)
export const OFFICIAL_CUSDC_MOCK: Address =
  "0xbD875FBC6048461f703691793049Da082CeF9e78";
export const OFFICIAL_USDC_MOCK: Address =
  "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";

export const DEPLOYMENT_FILE = path.resolve("deployments", "bscTestnet.json");

export function getDeployerAccount(): PrivateKeyAccount {
  const raw = process.env.BSC_TESTNET_PRIVATE_KEY?.trim();
  if (!raw) {
    throw new Error(
      "Missing BSC_TESTNET_PRIVATE_KEY in environment or .env file."
    );
  }
  const normalized = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error(
      "BSC_TESTNET_PRIVATE_KEY is malformed (expected 32-byte hex string)."
    );
  }
  return privateKeyToAccount(normalized);
}

export function deriveRoleAccount(roleTag: string): PrivateKeyAccount {
  const raw = process.env.BSC_TESTNET_PRIVATE_KEY?.trim();
  if (!raw) {
    throw new Error(
      "Missing BSC_TESTNET_PRIVATE_KEY in environment or .env file."
    );
  }
  const normalized = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) {
    throw new Error(
      "BSC_TESTNET_PRIVATE_KEY is malformed (expected 32-byte hex string)."
    );
  }
  const derivedKey = keccak256(concatHex([normalized, stringToHex(roleTag)]));
  return privateKeyToAccount(derivedKey);
}

export async function assertSufficientGas(
  publicClient: PublicClient,
  address: Address,
  minEther = "0.01"
): Promise<bigint> {
  const balance = await publicClient.getBalance({ address });
  const required = parseEther(minEther);
  if (balance < required) {
    throw new Error(
      [
        `Insufficient tBNB balance on BSC Testnet (chainId ${BSC_TESTNET_CHAIN_ID}).`,
        `  Deployer address: ${address}`,
        `  Current balance:  ${formatEther(balance)} tBNB`,
        `  Recommended gas:  ~0.05-0.10 tBNB (minimum check: ${minEther} tBNB)`,
        `  Faucet URL:       https://www.bnbchain.org/en/testnet-faucet`,
      ].join("\n")
    );
  }
  return balance;
}

export interface HardhatArtifact {
  abi: Abi;
  bytecode: Hex;
  deployedBytecode: Hex;
}

export function loadArtifact(contractName: string): HardhatArtifact {
  const artifactPath = path.resolve(
    "artifacts",
    "contracts",
    `${contractName}.sol`,
    `${contractName}.json`
  );
  if (!fs.existsSync(artifactPath)) {
    throw new Error(
      `Compiled artifact not found at ${artifactPath}. Run "npx hardhat compile" first.`
    );
  }
  const parsed = JSON.parse(fs.readFileSync(artifactPath, "utf8")) as {
    abi: Abi;
    bytecode: Hex;
    deployedBytecode: Hex;
  };
  return {
    abi: parsed.abi,
    bytecode: parsed.bytecode,
    deployedBytecode: parsed.deployedBytecode,
  };
}

export function txRecord(hash: Hex) {
  return {
    hash,
    bscScanUrl: `${BSCSCAN_TX_BASE}${hash}`,
  };
}

export function bytecodeByteLength(hex: Hex): number {
  return (hex.length - 2) / 2;
}

export function writeDeploymentJson(data: unknown): void {
  fs.mkdirSync(path.dirname(DEPLOYMENT_FILE), { recursive: true });
  fs.writeFileSync(DEPLOYMENT_FILE, JSON.stringify(data, null, 2) + "\n", "utf8");
}

export function readDeploymentJson<T = Record<string, unknown>>(): T {
  if (!fs.existsSync(DEPLOYMENT_FILE)) {
    throw new Error(
      `Deployment file not found at ${DEPLOYMENT_FILE}. Run "npm run deploy:bsc-testnet" first.`
    );
  }
  return JSON.parse(fs.readFileSync(DEPLOYMENT_FILE, "utf8")) as T;
}

export const ERC20_MOCK_ABI = [
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export const ERC7984_MINIMAL_ABI = [
  {
    type: "function",
    name: "setOperator",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "until", type: "uint48" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "isOperator",
    stateMutability: "view",
    inputs: [
      { name: "holder", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "confidentialBalanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "decimals",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint8" }],
  },
] as const;
