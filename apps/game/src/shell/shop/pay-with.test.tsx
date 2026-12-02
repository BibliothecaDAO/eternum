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

import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";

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
        <PayWith payer="0x4a1" passkey={false} quote={QUOTE} cents={999} onAsking={() => {}} onSent={() => {}} />
      </QueryClientProvider>,
    ),
  );
  mounted.push(() => act(() => root.unmount()));
  for (let tries = 0; tries < 50 && !container.querySelector("[data-pay-tokens]"); tries++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  return container;
};

it("lists every token it takes, native USDC open to a wallet holding enough, the rest greyed with what the wallet holds", async () => {
  held.set(BigInt(MAINNET_TOKENS.usdc.address), 20_000_000n);
  cost.mockResolvedValue(10_164_679n);
  const page = await mount();
  const offered = [...page.querySelectorAll<HTMLButtonElement>("[data-pay-tokens] button")];
  expect(offered).toHaveLength(Object.keys(MAINNET_TOKENS).length);
  const open = offered.filter((button) => !button.disabled).map((button) => button.textContent);
  expect(open).toHaveLength(1);
  expect(open[0]).toContain(MAINNET_TOKENS.usdc.symbol);
  expect(open[0]).not.toContain(MAINNET_TOKENS.usdcE.symbol);
  const greyed = offered.filter((button) => button.disabled);
  expect(greyed.every((button) => button.textContent?.includes(FRAGMENTS_PAGE_WORDS.holds(0)))).toBe(true);
  expect(page.textContent).not.toContain(failureLine("market"));
});

it("says when the prices could not be read, even while the wallet can pay in LORDS", async () => {
  held.set(BigInt(MAINNET_TOKENS.lords.address), 10_000n * WEI);
  held.set(BigInt(MAINNET_TOKENS.eth.address), 10n ** 17n);
  cost.mockRejectedValue(new Error("Ekubo quoter: 503"));
  const page = await mount();
  const open = [...page.querySelectorAll<HTMLButtonElement>("[data-pay-tokens] button")].filter((b) => !b.disabled);
  expect(open.map((button) => button.textContent)).toEqual([expect.stringContaining(MAINNET_TOKENS.lords.symbol)]);
  expect(page.textContent).toContain(failureLine("market"));
});

it("says when one token's price could not be read, while another it holds is payable", async () => {
  held.set(BigInt(MAINNET_TOKENS.strk.address), 1_000n * WEI);
  held.set(BigInt(MAINNET_TOKENS.survivor.address), 1_000n * WEI);
  cost.mockImplementation(async (address: string) => {
    if (address === MAINNET_TOKENS.strk.address) return 400n * WEI;
    throw new Error("Ekubo quoter: 503");
  });
  const page = await mount();
  const open = [...page.querySelectorAll<HTMLButtonElement>("[data-pay-tokens] button")].filter((b) => !b.disabled);
  expect(open.map((button) => button.textContent)).toEqual([expect.stringContaining(MAINNET_TOKENS.strk.symbol)]);
  expect(page.textContent).toContain(failureLine("market"));
});
