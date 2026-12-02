import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const held = vi.hoisted(() => new Map<bigint, bigint>());
const cost = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/chain", async (original) => ({
  ...(await original<typeof import("@realms-world/chain")>()),
  ekuboLordsCost: cost,
  ekuboLordsPurchase: vi.fn(async () => ({ sellAmount: 0n, maxSellAmount: 0n, calls: [] })),
}));
vi.mock("@/ui/modules/identity/wallet-send", () => ({
  defaultWalletFeeOf: vi.fn(),
  tokenBalanceOf: async (_provider: unknown, token: string) => held.get(BigInt(token)) ?? 0n,
}));
vi.mock("@/shell/value/wallet-actions", () => ({ WalletSign: () => null }));

import { MAINNET_TOKENS, splitLordsPayment } from "@realms-world/chain";

import { PayWith } from "./pay-with";

const WEI = 10n ** 18n;
const SPLIT = splitLordsPayment(2_660n * WEI);
const QUOTE = {
  id: "quote-usdc",
  lordsWei: String(2_660n * WEI),
  token: MAINNET_TOKENS.lords.address,
  treasury: "0x7a",
  treasuryWei: String(SPLIT.treasuryWei),
  veLords: "0x91b",
  veLordsWei: String(SPLIT.veLordsWei),
  expiresAt: 0,
};

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
  held.clear();
  vi.clearAllMocks();
});

const mount = async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PayWith payer="0x4a1" passkey={false} quote={QUOTE} cents={999} onSent={() => {}} />
      </QueryClientProvider>,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  for (let tries = 0; tries < 50 && !container.querySelector("[data-pay-tokens]"); tries++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  return container;
};

it("offers native USDC to a wallet that holds enough of it, and not the bridged USDC.e it does not hold", async () => {
  held.set(BigInt(MAINNET_TOKENS.usdc.address), 20_000_000n);
  cost.mockResolvedValue(10_164_679n);
  const page = await mount();
  const offered = [...page.querySelectorAll("[data-pay-tokens] button")].map((button) => button.textContent);
  expect(offered).toHaveLength(1);
  expect(offered[0]).toContain(MAINNET_TOKENS.usdc.symbol);
  expect(offered[0]).not.toContain(MAINNET_TOKENS.usdcE.symbol);
});
