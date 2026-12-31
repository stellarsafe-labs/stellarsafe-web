"use client";

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TxProvider } from "@/components/tx/tx-provider";
import { ConnectWalletDialog } from "@/components/app/connect-wallet-dialog";
import { WalletProvider } from "@/lib/wallet/wallet-provider";
import { ContractError } from "@stellarsafe/sdk";
import { TreasuryNotFoundError } from "@/lib/contract/gateway";
import { DEMO_STORAGE_KEY } from "@/lib/demo/store";
import { getBackend } from "@/lib/treasury/backend";
import { isDemo } from "@/lib/config";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5_000,
        refetchOnWindowFocus: true,
        // Asking again gives the same answer, so don't retry these.
        retry: (count, error) =>
          !(error instanceof ContractError || error instanceof TreasuryNotFoundError) && count < 2,
      },
    },
  });
}

/** Keeps several demo tabs in sync, so you can play two signers side by side. */
function DemoTabSync() {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!isDemo) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== DEMO_STORAGE_KEY) return;
      getBackend().demo?.reload();
      void queryClient.invalidateQueries();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [queryClient]);
  return null;
}

export function Providers({ children, nonce }: { children: React.ReactNode; nonce?: string }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
        <TooltipProvider delayDuration={200}>
          <WalletProvider>
            <TxProvider>
              {children}
              <DemoTabSync />
              <ConnectWalletDialog />
            </TxProvider>
          </WalletProvider>
          <Toaster closeButton position="bottom-right" />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
