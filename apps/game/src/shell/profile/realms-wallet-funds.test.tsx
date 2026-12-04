import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EKUBO_ROUTER, MAINNET_TOKENS, type MainnetToken } from "@realms-world/chain";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

const WEI = 10n ** 18n;
const LORDS = MAINNET_TOKENS.lords.address;
const TEST_LORDS = "0x9e57";
const ledger = vi.hoisted(() => ({ token: "", balances: new Map<string, bigint[]>() }));
const signs = vi.hoisted(() => [] as { owner: string; calls: unknown[] }[]);
const failing = vi.hoisted(() => new Map<string, number>());
const balanceOf = vi.hoisted(() => async (token: string) => {
  const key = BigInt(token).toString(16);
  const left = failing.get(key) ?? 0;
  if (left > 0) {
    failing.set(key, left - 1);
    throw new Error("rpc_429");
  }
  const next = ledger.balances.get(BigInt(token).toString(16)) ?? [0n];
  return next.length > 1 ? next.shift()! : next[0]!;
});
vi.mock("@/shell/value/wallet-actions", () => ({
  WalletSign: (props: { owner: string; calls: unknown[]; onLanded: () => void }) => {
    signs.push(props);
    return (
      <button type="button" onClick={props.onLanded}>
        Confirm with your passkey
      </button>
    );
  },
}));
vi.mock("../value/ledger", async (actual) => ({
  ...(await actual<typeof import("../value/ledger")>()),
  environmentLedger: () => ({
    lordsToken: async () => ledger.token,
    balanceOf: (token: string) => balanceOf(token),
  }),
}));
const quoting = vi.hoisted(() => vi.fn());
vi.mock("@realms-world/chain", async (actual) => ({
  ...(await actual<typeof import("@realms-world/chain")>()),
  ekuboExactIn: quoting,
}));
vi.mock("@/ui/modules/identity/wallet-send", () => ({
  tokenBalanceOf: (_provider: unknown, token: string) => balanceOf(token),
}));

import { RealmsWalletFunds } from "./realms-wallet-funds";
import { invalidateWalletBalances } from "../value/use-lords-balance";
import { shortAddress } from "@/ui/design-system/kit/address";
import { WALLET_WORDS } from "@/ui/design-system/kit/words";

const ADDRESS = "0x6c3d70a2d9197da8e24ee33ec8e26b00faccfaafe0fa9bd0003c0eb11397b4f";
const EXCHANGE = "0x0213c67ed78bc280887234fe5ed5e77272465317978ae86c25a71531d9332a2d";

const holding = (token: string, balances: Record<string, bigint[]>) => {
  ledger.token = token;
  ledger.balances = new Map(Object.entries(balances).map(([at, held]) => [BigInt(at).toString(16), held]));
};

const mounted: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  signs.length = 0;
  failing.clear();
  vi.restoreAllMocks();
});

let client: QueryClient;
const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RealmsWalletFunds address={ADDRESS} />
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(container.querySelector("button")).not.toBeNull(), { timeout: 3_000 });
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};
const press = (container: HTMLElement, word: string) =>
  act(async () => [...container.querySelectorAll("button")].find((button) => button.textContent === word)!.click());
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const button = (container: HTMLElement, word: string) =>
  [...container.querySelectorAll("button")].find((each) => each.textContent === word);
const tokenChoices = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-send-tokens] button")].map((choice) => choice.textContent);
const transfer = (token: string, units: bigint) => ({
  contractAddress: token,
  entrypoint: "transfer",
  calldata: [EXCHANGE, String(units), "0"],
});

it("lists the tokens the wallet holds and sends any of them, the whole balance at Max, after the passkey", async () => {
  holding(LORDS, {
    [LORDS]: [1_700n * WEI + WEI / 2n],
    [MAINNET_TOKENS.eth.address]: [12n * 10n ** 15n],
    [MAINNET_TOKENS.survivor.address]: [400n * WEI],
    [MAINNET_TOKENS.usdc.address]: [25_000_000n, 0n],
  });
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')).not.toBeNull());
  expect([...funds.querySelectorAll("[data-wallet-holding]")].map((row) => row.textContent)).toEqual([
    "LORDS1,700.5",
    "ETH0.012",
    "STRK0",
    "SURVIVOR400",
    "USDC25",
  ]);
  await press(funds, WALLET_WORDS.send);
  expect(tokenChoices(funds)).toEqual(["LORDS", "ETH", "SURVIVOR", "USDC"]);
  await press(funds, "USDC");
  const [to, amount] = [...funds.querySelectorAll("input")];
  await press(funds, WALLET_WORDS.sendMax);
  expect(amount!.value).toBe("25");
  await type(to!, "0xnot");
  expect(funds.textContent).toContain(WALLET_WORDS.notAnAddress);
  await type(to!, ADDRESS);
  expect(funds.textContent).toContain(WALLET_WORDS.ownAddress);
  expect(funds.textContent).not.toContain(WALLET_WORDS.notAnAddress);
  expect(button(funds, WALLET_WORDS.review)!.disabled).toBe(true);
  await type(to!, EXCHANGE);
  await type(amount!, "25.000001");
  expect(funds.textContent).toContain(WALLET_WORDS.notAnAmount);
  await type(amount!, "25");
  await press(funds, WALLET_WORDS.review);
  expect(funds.textContent).toContain(WALLET_WORDS.sendLine("25", "USDC", shortAddress(EXCHANGE)));
  expect(signs.at(-1)).toEqual({
    owner: ADDRESS,
    calls: [transfer(MAINNET_TOKENS.usdc.address, 25_000_000n)],
    onLanded: expect.any(Function),
  });
  await press(funds, WALLET_WORDS.confirmPasskey);
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')?.textContent).toBe("USDC0"));
  expect(funds.textContent).toContain(WALLET_WORDS.sent);
});

it.each((Object.keys(MAINNET_TOKENS) as MainnetToken[]).filter((key) => key !== "lords"))(
  "sends all of a wallet's %s with no LORDS held, our paymaster paying the fee",
  async (key) => {
    const { address, decimals } = MAINNET_TOKENS[key];
    const held = 3n * 10n ** BigInt(decimals);
    holding(LORDS, { [LORDS]: [0n], [address]: [held] });
    const funds = await mount();
    await vi.waitFor(() => expect(button(funds, WALLET_WORDS.send)!.disabled).toBe(false));
    await press(funds, WALLET_WORDS.send);
    expect(tokenChoices(funds)).toEqual([MAINNET_TOKENS[key].symbol]);
    const [to, amount] = [...funds.querySelectorAll("input")];
    await press(funds, WALLET_WORDS.sendMax);
    expect(amount!.value).toBe("3");
    await type(to!, EXCHANGE);
    await press(funds, WALLET_WORDS.review);
    expect(signs.at(-1)!.calls).toEqual([transfer(address, held)]);
  },
);

it("on dev sends the test LORDS its ledger counts, the whole balance at Max", async () => {
  holding(TEST_LORDS, { [TEST_LORDS]: [1_000n * WEI] });
  const funds = await mount();
  await press(funds, WALLET_WORDS.send);
  const [to, amount] = [...funds.querySelectorAll("input")];
  await press(funds, WALLET_WORDS.sendMax);
  expect(amount!.value).toBe("1000");
  await type(to!, EXCHANGE);
  await press(funds, WALLET_WORDS.review);
  expect(signs.at(-1)!.calls).toEqual([transfer(TEST_LORDS, 1_000n * WEI)]);
});

it("offers no Send while the wallet holds nothing", async () => {
  holding(LORDS, { [LORDS]: [0n] });
  const funds = await mount();
  expect(button(funds, WALLET_WORDS.send)!.disabled).toBe(true);
});

it("says the wallet could not be read when a token's balance read fails, never showing it as empty, and reads it again", async () => {
  holding(LORDS, { [LORDS]: [0n], [MAINNET_TOKENS.usdc.address]: [40_000_000n] });
  failing.set(BigInt(MAINNET_TOKENS.usdc.address).toString(16), 1);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const funds = await mount();
  await vi.waitFor(() => expect(funds.textContent).toContain(WALLET_WORDS.walletUnread));
  expect(funds.querySelector('[data-wallet-holding="usdc"]')).toBeNull();
  await press(funds, WALLET_WORDS.tryAgain);
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')?.textContent).toBe("USDC40"));
  expect(funds.textContent).not.toContain(WALLET_WORDS.walletUnread);
});

it("shows what a shop payment left once the shop refreshes the wallet's balances, so Max never offers spent tokens", async () => {
  holding(LORDS, { [LORDS]: [0n], [MAINNET_TOKENS.usdc.address]: [40_000_000n, 30_000_000n] });
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')?.textContent).toBe("USDC40"));
  await act(async () => invalidateWalletBalances(client));
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')?.textContent).toBe("USDC30"));
});

it("copies the wallet's address to receive tokens", async () => {
  holding(LORDS, { [LORDS]: [0n] });
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  onTestFinished(() => void vi.unstubAllGlobals());
  const funds = await mount();
  await press(funds, WALLET_WORDS.receive);
  expect(writeText).toHaveBeenCalledWith(ADDRESS);
});

it("shows each balance in full and truncated, the smallest held amount as dust, never as none", async () => {
  holding(LORDS, { [LORDS]: [12_345n * WEI], [MAINNET_TOKENS.eth.address]: [500n] });
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="eth"]')).not.toBeNull());
  expect(funds.querySelector('[data-wallet-holding="lords"]')?.textContent).toBe("LORDS12,345");
  expect(funds.querySelector('[data-wallet-holding="eth"]')?.textContent).toBe("ETH<0.0001");
});

it("keeps what was read and Receive in view when the LORDS read fails, says so, and reads it again", async () => {
  holding(LORDS, { [LORDS]: [7n * WEI], [MAINNET_TOKENS.usdc.address]: [40_000_000n] });
  failing.set(BigInt(LORDS).toString(16), 2);
  vi.spyOn(console, "error").mockImplementation(() => {});
  const funds = await mount();
  await vi.waitFor(() => expect(funds.textContent).toContain(WALLET_WORDS.walletUnread));
  expect(funds.querySelector('[data-wallet-holding="usdc"]')?.textContent).toBe("USDC40");
  expect(funds.querySelector('[data-wallet-holding="lords"]')).toBeNull();
  expect(button(funds, WALLET_WORDS.receive)).toBeDefined();
  await press(funds, WALLET_WORDS.tryAgain);
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="lords"]')?.textContent).toBe("LORDS7"));
});

it("keeps the chosen token when its balance runs out while the form is open, and refuses the amount", async () => {
  holding(LORDS, { [LORDS]: [5n * WEI], [MAINNET_TOKENS.usdc.address]: [25_000_000n, 0n] });
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')).not.toBeNull());
  await press(funds, WALLET_WORDS.send);
  await press(funds, "USDC");
  const [to, amount] = [...funds.querySelectorAll("input")];
  await type(to!, EXCHANGE);
  await type(amount!, "10");
  expect(button(funds, WALLET_WORDS.review)!.disabled).toBe(false);
  await act(async () => invalidateWalletBalances(client));
  await vi.waitFor(() => expect(funds.textContent).toContain(WALLET_WORDS.notAnAmount));
  expect(tokenChoices(funds)).toEqual(["LORDS", "USDC"]);
  expect(funds.querySelector('[data-send-tokens] [aria-pressed="true"]')?.textContent).toBe("USDC");
  expect(button(funds, WALLET_WORDS.review)!.disabled).toBe(true);
});

const ETH = MAINNET_TOKENS.eth.address;
const SURVIVOR = MAINNET_TOKENS.survivor.address;
const USDC = MAINNET_TOKENS.usdc.address;
const quoteInto = (extensions: Record<string, string> = {}) =>
  quoting.mockImplementation(async ({ input, amountIn }: { input: string; amountIn: bigint }) => ({
    amountOut: input === ETH ? 20_000_000n : 16_000_000n,
    routes: [
      {
        pools: [{ token0: USDC, token1: input, fee: 1n, tickSpacing: 200n, extension: extensions[input] ?? "0x0" }],
        amountIn,
      },
    ],
  }));
const sellRows = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-convert-sell]")].map((row) => row.getAttribute("data-convert-sell"));

it("converts every other held token into USDC in one transaction, each sold whole, and never swaps the USDC held", async () => {
  holding(LORDS, { [LORDS]: [0n], [ETH]: [12n * 10n ** 15n], [SURVIVOR]: [400n * WEI], [USDC]: [25_000_000n] });
  quoteInto();
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="usdc"]')).not.toBeNull());
  await press(funds, WALLET_WORDS.convert);
  expect(sellRows(funds)).toEqual(["eth", "survivor"]);
  await vi.waitFor(() => expect(button(funds, WALLET_WORDS.convertTo("USDC"))!.disabled).toBe(false));
  await press(funds, WALLET_WORDS.convertTo("USDC"));
  expect(funds.textContent).toContain(WALLET_WORDS.convertLine("36", "USDC"));
  const calls = signs.at(-1)!.calls as { contractAddress: string; entrypoint: string; calldata: string[] }[];
  expect(calls.map(({ contractAddress, entrypoint }) => [contractAddress, entrypoint])).toEqual([
    [ETH, "transfer"],
    [EKUBO_ROUTER, "multi_multihop_swap"],
    [EKUBO_ROUTER, "clear_minimum"],
    [EKUBO_ROUTER, "clear"],
    [SURVIVOR, "transfer"],
    [EKUBO_ROUTER, "multi_multihop_swap"],
    [EKUBO_ROUTER, "clear_minimum"],
    [EKUBO_ROUTER, "clear"],
  ]);
  expect(calls[0]!.calldata).toEqual([EKUBO_ROUTER, `0x${(12n * 10n ** 15n).toString(16)}`, "0x0"]);
  expect(calls[2]!.calldata).toEqual([USDC, `0x${19_900_000n.toString(16)}`, "0x0"]);
  await press(funds, WALLET_WORDS.confirmPasskey);
  await vi.waitFor(() => expect(funds.textContent).toContain(WALLET_WORDS.sent));
});

it("shows a token whose only route leaves the sponsored pools as having no route, and converts the rest without it", async () => {
  holding(LORDS, { [LORDS]: [0n], [ETH]: [12n * 10n ** 15n], [SURVIVOR]: [400n * WEI] });
  quoteInto({ [SURVIVOR]: "0x1234" });
  const funds = await mount();
  await vi.waitFor(() => expect(funds.querySelector('[data-wallet-holding="survivor"]')).not.toBeNull());
  await press(funds, WALLET_WORDS.convert);
  await vi.waitFor(() =>
    expect(funds.querySelector('[data-convert-sell="survivor"]')?.textContent).toContain(WALLET_WORDS.convertNoRoute),
  );
  await vi.waitFor(() => expect(button(funds, WALLET_WORDS.convertTo("USDC"))!.disabled).toBe(false));
  await press(funds, WALLET_WORDS.convertTo("USDC"));
  expect((signs.at(-1)!.calls as { contractAddress: string }[]).map(({ contractAddress }) => contractAddress)).toEqual([
    ETH,
    EKUBO_ROUTER,
    EKUBO_ROUTER,
    EKUBO_ROUTER,
  ]);
});
