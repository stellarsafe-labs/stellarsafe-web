import { vi } from "vitest";

/** Who is connected and which page is open. Mocks read this, so it must not import app code. */
export const session = {
  address: null as string | null,
  params: {} as Record<string, string>,
  push: vi.fn(),
  setConnectDialogOpen: vi.fn(),
};

/** For `vi.mock("@/lib/wallet/wallet-provider", ...)`. */
export const walletModule = {
  useWallet: () => ({
    address: session.address,
    sign: async (xdr: string) => xdr,
    ensureApiSession: async () => {},
    setConnectDialogOpen: session.setConnectDialogOpen,
  }),
};

/** For `vi.mock("next/navigation", ...)`. */
export const navigationModule = {
  useParams: () => session.params,
  usePathname: () => "/",
  useRouter: () => ({ push: session.push }),
};
