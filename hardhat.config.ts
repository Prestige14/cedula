import fs from "node:fs";
import fhevmPlugin from "@fhevm/hardhat-plugin-v3";
import hardhatToolboxViemPlugin from "@nomicfoundation/hardhat-toolbox-viem";
import { defineConfig } from "hardhat/config";

if (fs.existsSync(".env")) {
  process.loadEnvFile?.(".env");
}

function getBscTestnetAccounts(): string[] {
  const raw = process.env.BSC_TESTNET_PRIVATE_KEY?.trim();
  if (!raw) return [];
  return [raw.startsWith("0x") ? raw : `0x${raw}`];
}

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, fhevmPlugin],
  solidity: {
    version: "0.8.27",
    settings: {
      evmVersion: "cancun",
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    bscTestnet: {
      type: "http",
      chainType: "l1",
      chainId: 97,
      url:
        process.env.BSC_TESTNET_RPC_URL?.trim() ||
        "https://bsc-testnet-rpc.publicnode.com",
      accounts: getBscTestnetAccounts(),
    },
  },
});
