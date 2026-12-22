import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

const held = vi.hoisted(() => new Map<bigint, bigint>());
const cost = vi.hoisted(() => vi.fn());
const unanswered = vi.hoisted(() => new Set<bigint>());
const readBalance = vi.hoisted(() =>
  vi.fn(async (token: bigint) => (unanswered.has(token) ? new Promise<bigint>(() => {}) : (held.get(token) ?? 0n))),
);
vi.mock("@realms-world/chain", async (original) => ({
  ...(await original<typeof import("@realms-world/chain")>()),
  ekuboLordsPurchase: async ({ sellToken }: { sellToken: string }) => {
    const most = await cost(sellToken);
    return { sellAmount: most, maxSellAmount: most, calls: [] };
  },
}));
vi.mock("@/ui/modules/identity/wallet-send", async (original) => ({
  ...(await original<typeof import("@/ui/modules/identity/wallet-send")>()),
  defaultWalletFeeOf: vi.fn(),
}));
vi.mock("@/runtime/l2-rpc", async (original) => ({
  ...(await original<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({
    callContract: async ({ contractAddress }: { contractAddress: string }) => [
      String(await readBalance(BigInt(contractAddress))),
      "0",
    ],
  }),
}));
vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));

import { MAINNET_TOKENS, splitLordsPayment } from "@realms-world/chain";

import { appQueryClient } from "@/runtime/query-client";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { leaveLauncherPages, openLauncherPage } from "@/testing/launcher-page";
import { identityClient } from "@/hooks/context/identity-session";
import { StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";
import { useHoldings } from "@/shell/profile/wallet-holdings";
import { useTokenBalances, WALLET_TOKENS } from "@/shell/value/token-balance";
import { useLordsBalance } from "@/shell/value/use-lords-balance";
import { nonEmpty } from "@/testing/non-empty";
import { TokensWindow } from "./tokens-window";

const WEI = 10n ** 18n;
const SPLIT = splitLordsPayment({ treasury: "0x7a", veLords: "0x91b" }, 2_660n * WEI);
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
beforeAll(giveTestPageAnInterfaceSurface);
afterEach(async () => {
  await leaveLauncherPages();
  for (const unmount of mounted.splice(0)) unmount();
  held.clear();
  unanswered.clear();
  vi.clearAllMocks();
});

const tile = (page: HTMLElement, token: keyof typeof MAINNET_TOKENS) =>
  [...page.querySelectorAll<HTMLButtonElement>("[data-pay-token]")].find((button) =>
    button.textContent?.startsWith(MAINNET_TOKENS[token].symbol),
  )!;
const openTiles = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLButtonElement>("[data-pay-token]:not(:disabled)")].map((button) => button.textContent);

const mount = async () => {
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 999, cents: 999, quote: QUOTE });
  const { page } = await openLauncherPage(
    {
      "/shop": (
        <TokensWindow
          from={{ address: "0x4a1", name: words.wallet.starknetWallet, passkey: false }}
          order={999}
          game={{ chainId: "0x52", gameId: 7 }}
          onAsking={() => () => {}}
          onPaid={() => {}}
          onSwitch={() => {}}
          onClose={() => {}}
        />
      ),
    },
    { at: "/shop" },
  );
  return page;
};

it("lists every token it takes, native USDC open to a wallet holding enough, the rest greyed with what the wallet holds", async () => {
  held.set(BigInt(MAINNET_TOKENS.usdc.address), 20_000_000n);
  cost.mockResolvedValue(10_164_679n);
  const page = await mount();
  await vi.waitFor(() => expect(openTiles(page)).toHaveLength(1));
  const offered = [...page.querySelectorAll<HTMLButtonElement>("[data-pay-token]")];
  expect(offered).toHaveLength(Object.keys(MAINNET_TOKENS).length);
  const open = offered.filter((button) => !button.disabled).map((button) => button.textContent);
  expect(open).toHaveLength(1);
  expect(open[0]).toContain(MAINNET_TOKENS.usdc.symbol);
  const greyed = offered.filter((button) => button.disabled);
  expect(nonEmpty(greyed).every((button) => button.textContent?.includes(words.fragmentsPage.holds(0)))).toBe(true);
  expect(page.textContent).not.toContain(failureLine("market"));
});

it("says when the prices could not be read, even while the wallet can pay in LORDS", async () => {
  held.set(BigInt(MAINNET_TOKENS.lords.address), 10_000n * WEI);
  held.set(BigInt(MAINNET_TOKENS.eth.address), 10n ** 17n);
  cost.mockRejectedValue(new Error("Ekubo quoter: 503"));
  const page = await mount();
  await vi.waitFor(() => {
    expect(openTiles(page)).toEqual([expect.stringContaining(MAINNET_TOKENS.lords.symbol)]);
    expect(page.textContent).toContain(failureLine("market"));
  });
});

it("says when one token's price could not be read, while another it holds is payable", async () => {
  held.set(BigInt(MAINNET_TOKENS.strk.address), 1_000n * WEI);
  held.set(BigInt(MAINNET_TOKENS.survivor.address), 1_000n * WEI);
  cost.mockImplementation(async (address: string) => {
    if (address === MAINNET_TOKENS.strk.address) return 400n * WEI;
    throw new Error("Ekubo quoter: 503");
  });
  const page = await mount();
  await vi.waitFor(() => {
    expect(openTiles(page)).toEqual([expect.stringContaining(MAINNET_TOKENS.strk.symbol)]);
    expect(page.textContent).toContain(failureLine("market"));
  });
});

it("shows and opens the LORDS held while the other tokens are still being read", async () => {
  held.set(BigInt(MAINNET_TOKENS.lords.address), 10_000n * WEI);
  for (const key of ["eth", "strk", "survivor", "usdc"] as const) unanswered.add(BigInt(MAINNET_TOKENS[key].address));
  const page = await mount();
  await vi.waitFor(() => expect(tile(page, "lords").disabled).toBe(false));
  expect(tile(page, "lords").textContent).toContain(words.fragmentsPage.holds(10_000));
  expect(tile(page, "eth").textContent).toBe(MAINNET_TOKENS.eth.symbol);
  expect(tile(page, "lords").getAttribute("aria-pressed")).toBe("true");
});

it("picks no token for the player while an earlier one is unread, and never says the wallet is short before it knows", async () => {
  held.set(BigInt(MAINNET_TOKENS.usdc.address), 20_000_000n);
  unanswered.add(BigInt(MAINNET_TOKENS.lords.address));
  cost.mockResolvedValue(10_164_679n);
  const page = await mount();
  await vi.waitFor(() => expect(tile(page, "usdc").disabled).toBe(false));
  expect(page.querySelector('[data-pay-token][aria-pressed="true"]')).toBeNull();
  expect(page.textContent).toContain(words.fragmentsPage.pricingTokens);
  await act(async () => tile(page, "usdc").click());
  expect(tile(page, "usdc").getAttribute("aria-pressed")).toBe("true");
});

it("reads a wallet's balance once for every surface that shows it, the ones opened after it was read too, however the address is written", async () => {
  const Surfaces = () => {
    useTokenBalances(WALLET_TOKENS, "0x04a1");
    useLordsBalance("0x4a1");
    useHoldings("0x4A1");
    return null;
  };
  const open = async () => {
    const root = createRoot(document.createElement("div"));
    mounted.push(() => act(() => root.unmount()));
    await act(async () =>
      root.render(
        <QueryClientProvider client={appQueryClient}>
          <Surfaces />
        </QueryClientProvider>,
      ),
    );
  };
  mounted.push(() => appQueryClient.clear());
  await open();
  await vi.waitFor(() => expect(appQueryClient.isFetching()).toBe(0));
  await open();
  expect(readBalance.mock.calls.map(([token]) => token).sort()).toEqual(
    WALLET_TOKENS.map(({ address }) => BigInt(address)).sort(),
  );
});
