import { createConfig as createZamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { bscTestnet as zamaBscPreset, type FheChain } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { createConfig as createWagmiConfig, http } from "wagmi";
import { bscTestnet as wagmiBscBase } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { BSC_TESTNET_RPC_URL } from "./contracts.ts";

export const cedulaBscTestnet = {
  ...wagmiBscBase,
  rpcUrls: {
    default: { http: [BSC_TESTNET_RPC_URL] },
    public: { http: [BSC_TESTNET_RPC_URL] },
  },
};

export const wagmiConfig = createWagmiConfig({
  chains: [cedulaBscTestnet],
  connectors: [injected()],
  transports: {
    [cedulaBscTestnet.id]: http(BSC_TESTNET_RPC_URL),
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
