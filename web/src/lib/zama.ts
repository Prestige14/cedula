import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as zamaBscPreset, type FheChain } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig as createWagmiConfig, fallback, http } from "wagmi";
import { bscTestnet as wagmiBscBase } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { BSC_TESTNET_RPC_URL, BSC_TESTNET_RPC_URLS } from "./contracts.ts";

export const cedulaBscTestnet = {
  ...wagmiBscBase,
  rpcUrls: {
    default: { http: [...BSC_TESTNET_RPC_URLS] },
    public: { http: [...BSC_TESTNET_RPC_URLS] },
  },
};

export const wagmiConfig = createWagmiConfig({
  chains: [cedulaBscTestnet],
  connectors: [injected()],
  transports: {
    [cedulaBscTestnet.id]: fallback(
      BSC_TESTNET_RPC_URLS.map((url) =>
        http(url, { timeout: 10_000, retryCount: 1 })
      ),
      { rank: false, retryCount: 1 }
    ),
  },
});

export const cedulaFheChain = {
  ...zamaBscPreset,
  network: BSC_TESTNET_RPC_URL,
} as const satisfies FheChain;

export function buildZamaConfig() {
  if (typeof window === "undefined") {
    return null;
  }
  return createZamaConfig({
    chains: [cedulaFheChain],
    wagmiConfig,
    relayers: {
      [cedulaFheChain.id]: web({
        offloadEncrypt: "auto",
        offloadWorker: "/encrypt.worker.js",
        timeout: 120_000,
      }),
    },
  });
}
