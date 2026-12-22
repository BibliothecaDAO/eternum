import { MAINNET_TOKENS } from "@realms-world/chain";
import { WALLET_GAS_TOKEN } from "@realms-world/identity/wallet";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { act, type ReactElement } from "react";
import { hash, WalletAccount } from "starknet";
import { afterEach, expect, it, vi } from "vitest";

const ledger = vi.hoisted(() => ({ balances: new Map<bigint, bigint>(), prices: 1n }));
vi.mock("@/runtime/l2-rpc", async (original) => ({
  ...(await original<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => chain,
}));
const chain = vi.hoisted(() => ({
  callContract: async ({ contractAddress }: { contractAddress: string }) => [
    String(ledger.balances.get(BigInt(contractAddress)) ?? 0n),
    "0",
  ],
  waitForTransaction: async () => ({ isReverted: () => false }),
}));
vi.mock("@realms-world/chain", async (original) => ({
  ...(await original<typeof import("@realms-world/chain")>()),
  ekuboLordsPurchase: async ({ sellToken }: { sellToken: string }) => ({
    sellAmount: 10_000_000n * ledger.prices,
    maxSellAmount: 10_100_000n * ledger.prices,
    calls: [{ contractAddress: sellToken, entrypoint: "transfer", calldata: ["0x1", String(ledger.prices), "0x0"] }],
  }),
  ekuboExactIn: async ({ input, amountIn }: { input: string; amountIn: bigint }) => ({
    amountOut: 20_000_000n * ledger.prices,
    routes: [
      {
        pools: [{ token0: MAINNET_TOKENS.usdc.address, token1: input, fee: 1n, tickSpacing: 200n, extension: "0x0" }],
        amountIn,
      },
    ],
  }),
}));
vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));

import { identityClient } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { LAB_WALLET_STANDINGS } from "@/shell/lab/app-lab-fixtures";
import { invalidateWalletBalances, WALLET_TOKENS } from "@/shell/value/token-balance";
import { settled } from "@/testing/launcher-page";
import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";
import { installWallet, StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";

import { TokensWindow } from "../shop/pay/tokens-window";
import { WalletAlert } from "./wallet-alert";
import { WalletSendWindow } from "./wallet-send-window";

const REDRAWN_AFTER_MS = 20;
const WEI = 10n ** 18n;
const LINKED = "0x04a1000000000000000000000000000000000000000000000000000000003e9f";
const FRIEND = "0x0213c67ed78bc280887234fe5ed5e77272465317978ae86c25a71531d9332a2d";
const { eth, usdc } = MAINNET_TOKENS;
const QUOTE = {
  id: "quote",
  lordsWei: String(100n * WEI),
  token: WALLET_GAS_TOKEN,
  treasury: "0x7a",
  treasuryWei: String(100n * WEI),
  veLords: "0x91b",
  veLordsWei: "0",
  expiresAt: 0,
};
const MOMENTS = ["nothing", "once chosen", "at the confirm", "while the wallet asks"] as const;
type Moment = (typeof MOMENTS)[number];

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
let queries: QueryClient;
let linkedWallet: ReturnType<typeof installWallet>;

const Window = ({ children }: { children: ReactElement }) => {
  queries = useQueryClient();
  return children;
};

const readAgain = async () => {
  await act(async () => {
    await Promise.all([invalidateWalletBalances(queries), appQueryClient.invalidateQueries()]);
    await new Promise((drawn) => setTimeout(drawn, REDRAWN_AFTER_MS));
  });
  await settled(() => expect(queries.isFetching() + appQueryClient.isFetching()).toBe(0));
};

const everythingArrives = async () => {
  ledger.prices = 2n;
  for (const { address } of [...WALLET_TOKENS, { address: WALLET_GAS_TOKEN }])
    ledger.balances.set(BigInt(address), 9_000n * WEI);
  await readAgain();
};

const priceForALinkedWallet = (once: Promise<void>) =>
  vi.spyOn(WalletAccount.prototype, "estimateInvokeFee").mockImplementation(async () => {
    await once;
    return { overall_fee: 1n } as Awaited<ReturnType<WalletAccount["estimateInvokeFee"]>>;
  });

const holdTheWallet = () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { get } = player.device;
  const signs = get.getMockImplementation()!;
  get.mockImplementation(async (asked) => {
    await held;
    return signs(asked);
  });
  priceForALinkedWallet(held);
  return release;
};

interface Signed {
  to: bigint;
  selector: bigint;
  calldata: bigint[];
}
const byPasskey = (): Signed[] =>
  player.identity.execute.mock.calls.flatMap(([execution]) =>
    (execution.message as { Calls: { To: string; Selector: string; Calldata: string[] }[] }).Calls.map((call) => ({
      to: BigInt(call.To),
      selector: BigInt(call.Selector),
      calldata: call.Calldata.map(BigInt),
    })),
  );
const byLinkedWallet = (): Signed[] =>
  (linkedWallet.transactions().flat() as { contract_address: string; entry_point: string; calldata: string[] }[]).map(
    (call) => ({
      to: BigInt(call.contract_address),
      selector: BigInt(hash.getSelectorFromName(call.entry_point)),
      calldata: call.calldata.map(BigInt),
    }),
  );

const buying = (address: string, passkey: boolean) => (
  <TokensWindow
    from={{ address, name: words.wallet.starknetWallet, passkey }}
    order={999}
    game={{ chainId: "0x52", gameId: 7 }}
    onAsking={() => () => {}}
    onPaid={() => {}}
    onSwitch={() => {}}
    onClose={() => {}}
  />
);
const inUsdc = words.fragmentsPage.payIn(999, usdc.symbol);

interface MoneyPath {
  window: () => ReactElement;
  choose?: () => Promise<void>;
  review?: () => Promise<void>;
  verb: string;
  pays: string;
  signed?: () => Signed[];
  paysFee?: boolean;
  recovering?: boolean;
  updating?: boolean;
}

const PATHS: Record<string, MoneyPath> = {
  "a Send": {
    window: () => <WalletSendWindow onClose={() => {}} />,
    choose: async () => {
      await settled(() => expect(page.title()).toBe(words.wallet.sendTitle(usdc.symbol)));
      await page.type(words.wallet.sendTo, FRIEND);
      await page.type(words.wallet.sendAmount, "20");
    },
    review: () => page.press(words.wallet.review),
    verb: words.wallet.confirmPasskey,
    pays: usdc.address,
    paysFee: true,
  },
  "a Convert": {
    window: () => <WalletSendWindow onClose={() => {}} />,
    review: async () => {
      ledger.balances.set(BigInt(eth.address), 12n * 10n ** 15n);
      await readAgain();
      await settled(() => expect(page.title()).toBe(words.wallet.sendTitle(eth.symbol)));
      await page.click(page.dialog()!.querySelector<HTMLElement>('[data-wallet-holding="eth"]')!);
      await page.press(words.wallet.convert);
      await settled(() => expect(page.button(words.wallet.convertTo(usdc.symbol))?.disabled).toBe(false));
      await page.press(words.wallet.convertTo(usdc.symbol));
    },
    verb: words.wallet.confirmPasskey,
    pays: eth.address,
    paysFee: true,
  },
  "a purchase from the Realms wallet": {
    window: () => buying(REALMS_WALLET_ADDRESS, true),
    verb: inUsdc,
    pays: usdc.address,
  },
  "a purchase from a linked wallet": {
    window: () => buying(LINKED, false),
    verb: inUsdc,
    pays: usdc.address,
    signed: byLinkedWallet,
  },
  "a canceled recovery": {
    window: () => <WalletAlert />,
    verb: words.wallet.cancelRecovery,
    pays: REALMS_WALLET_ADDRESS,
    recovering: true,
  },
  "a wallet update": {
    window: () => <WalletAlert />,
    verb: words.wallet.confirmPasskey,
    pays: REALMS_WALLET_ADDRESS,
    updating: true,
  },
};

const leave = async () => {
  await page.close();
  player.leave();
  ledger.balances.clear();
  ledger.prices = 1n;
};
afterEach(leave);

const confirmed = async (path: MoneyPath, late: Moment) => {
  player = signInTestPlayer({ recovering: path.recovering });
  linkedWallet = installWallet("braavos", { account: LINKED });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 999, cents: 999, quote: QUOTE });
  if (path.updating) vi.spyOn(identityClient, "readWalletStanding").mockResolvedValue(LAB_WALLET_STANDINGS.update);
  ledger.balances.set(BigInt(usdc.address), 40_000_000n);
  if (path.paysFee) ledger.balances.set(BigInt(WALLET_GAS_TOKEN), 100n * WEI);
  priceForALinkedWallet(Promise.resolve());
  page = await openWindowInTestPage(<Window>{path.window()}</Window>);
  await path.choose?.();
  if (late === "once chosen") await everythingArrives();
  await path.review?.();
  await settled(() => expect(page.button(path.verb)?.disabled).toBe(false));
  if (late === "at the confirm") await everythingArrives();
  await settled(() => expect(page.button(path.verb)?.disabled).toBe(false));
  const reviewed = path.window().type === TokensWindow ? page.title() : page.text();
  const release = late === "while the wallet asks" ? holdTheWallet() : () => {};
  await page.press(path.verb);
  if (late === "while the wallet asks") await everythingArrives();
  release();
  const signed = path.signed ?? byPasskey;
  await settled(() => expect(signed()).not.toEqual([]));
  return { reviewed, signed: signed() };
};

const momentsOf = (name: string) => MOMENTS.slice(PATHS[name]!.choose ? 1 : 2);

it.each(Object.keys(PATHS).flatMap((name) => momentsOf(name).map((late) => [name, late] as const)))(
  "signs for %s what was reviewed, whatever arrives %s",
  async (name, late) => {
    const path = PATHS[name]!;
    const quiet = await confirmed(path, "nothing");
    expect(quiet.signed[0]!.to).toBe(BigInt(path.pays));
    await leave();
    expect(await confirmed(path, late)).toEqual(quiet);
  },
);

it("asks for another token when the chosen one no longer covers the price, and never takes one by itself", async () => {
  player = signInTestPlayer();
  linkedWallet = installWallet("braavos", { account: LINKED });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 999, cents: 999, quote: QUOTE });
  ledger.balances.set(BigInt(usdc.address), 40_000_000n);
  page = await openWindowInTestPage(<Window>{buying(LINKED, false)}</Window>);
  await settled(() => expect(page.button(inUsdc)?.disabled).toBe(false));
  ledger.balances.set(BigInt(WALLET_GAS_TOKEN), 9_000n * WEI);
  ledger.balances.set(BigInt(usdc.address), 1n);
  await readAgain();
  expect(page.text()).toContain(words.fragmentsPage.tooLittle(999, [usdc.symbol]));
  expect(page.button(inUsdc)).toBeUndefined();
  const lords = page.dialog()!.querySelector<HTMLElement>("[data-pay-token]:not(:disabled)")!;
  await page.click(lords);
  await settled(() => expect(page.button(words.fragmentsPage.payIn(999, "LORDS"))?.disabled).toBe(false));
});
