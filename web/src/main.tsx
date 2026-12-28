import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { ZamaProvider } from "@zama-fhe/react-sdk";
import { App } from "./App.tsx";
import { buildZamaConfig, wagmiConfig } from "./lib/zama.ts";
import "./index.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const zamaConfig = buildZamaConfig();

const rootEl = document.getElementById("root");
if (rootEl && zamaConfig) {
  createRoot(rootEl).render(
    <StrictMode>
      <WagmiProvider config={wagmiConfig}>
        <QueryClientProvider client={queryClient}>
          <ZamaProvider config={zamaConfig}>
            <App />
          </ZamaProvider>
        </QueryClientProvider>
      </WagmiProvider>
    </StrictMode>
  );
}
