import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MAINNET_TOKENS } from "@realms-world/chain";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));

const WEI = 10n ** 18n;
const LORDS = MAINNET_TOKENS.lords.address;
const balances = vi.hoisted(() => new Map<string, bigint>());
const balanceOf = vi.hoisted(() => async (token: string) => balances.get(BigInt(token).toString(16)) ?? 0n);
vi.mock("@/shell/value/wallet-actions", () => ({ WalletPicker: () => null, WalletSign: () => null }));
vi.mock("../value/ledger", async (actual) => ({
  ...(await actual<typeof import("../value/ledger")>()),
  environmentLedger: () => ({ lordsToken: async () => LORDS, balanceOf: (token: string) => balanceOf(token) }),
}));
vi.mock("@/ui/modules/identity/wallet-send", () => ({
  tokenBalanceOf: (_provider: unknown, token: string) => balanceOf(token),
}));
vi.mock("./realms-wallet-recovery", () => ({ RealmsWalletRecovery: () => null }));

import { WALLET_WORDS } from "@/ui/design-system/kit/words";

let useIdentitySessionStore: typeof import("@/hooks/context/identity-session").useIdentitySessionStore;
let identityClient: typeof import("@/hooks/context/identity-session").identityClient;
let noteDefaultWallet: typeof import("@/hooks/context/default-wallet").noteDefaultWallet;
let PayoutWalletPanel: typeof import("./payout-wallet-panel").PayoutWalletPanel;

const WALLET = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";

beforeEach(async () => {
  vi.resetModules();
  ({ identityClient, useIdentitySessionStore } = await import("@/hooks/context/identity-session"));
  ({ noteDefaultWallet } = await import("@/hooks/context/default-wallet"));
  ({ PayoutWalletPanel } = await import("./payout-wallet-panel"));
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  balances.clear();
  balances.set(BigInt(LORDS).toString(16), 1_250n * WEI);
  balances.set(BigInt(MAINNET_TOKENS.eth.address).toString(16), 12n * 10n ** 15n);
});

const mounted: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  vi.restoreAllMocks();
});

const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PayoutWalletPanel wallet={WALLET} email="you@mail.test" reward={null} onChanged={() => {}} />
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await vi.waitFor(() => expect(container.querySelector('[data-wallet-holding="eth"]')).not.toBeNull());
  return container;
};

const holdings = (panel: HTMLElement) =>
  [...panel.querySelectorAll("[data-wallet-holding]")]
    .map((row) => row.textContent)
    .filter((text) => !/^[A-Z]+0$/.test(text ?? ""));
const buttons = (panel: HTMLElement) => [...panel.querySelectorAll("button")].map((button) => button.textContent);

it("shows a linked wallet's holdings, with no Send or Convert, as only the Realms wallet can sign", async () => {
  const panel = await mount();
  expect(holdings(panel)).toEqual(["LORDS1,250", "ETH0.012"]);
  expect(buttons(panel)).not.toContain(WALLET_WORDS.send);
  expect(buttons(panel)).not.toContain(WALLET_WORDS.convert);
});

it("shows the Realms wallet's holdings with its Send and Convert", async () => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  });
  noteDefaultWallet("0x7", {
    address: WALLET,
    credentialId: "c",
    publicKeyX: "0x1",
    origin: "https://realms.test",
    rpId: "realms.test",
  });
  const panel = await mount();
  expect(holdings(panel)).toEqual(["LORDS1,250", "ETH0.012"]);
  expect(buttons(panel)).toContain(WALLET_WORDS.send);
  expect(buttons(panel)).toContain(WALLET_WORDS.convert);
});
