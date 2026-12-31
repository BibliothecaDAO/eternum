import { chooseLanguage } from "@/language";
import { LAB_CONTROLLER_CLASS } from "@/shell/lab/lab-wallet";
import { FRONTIER_SEASON } from "../../../../../config/source/frontier/season";
import type { FragmentSpendCommand } from "@bibliothecadao/eternum";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => appChannel.current,
  allowsWebCheckout: () => appChannel.current === "web",
}));
const paymentMethods = vi.hoisted(() => ({
  read: {
    starknet: true,
    evm: null as {
      chainId: 1 | 11155111;
      tokens: readonly { key: "lords"; symbol: string; decimals: number }[];
      privyAppId: string;
    } | null,
    stripe: null as { publishableKey: string } | null,
    layerswap: null as { families: readonly ("evm" | "solana")[]; privyAppId: string } | null,
  },
}));

const l2 = vi.hoisted(() => ({ lords: "0x10e5" }));
vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  get L2_LORDS() {
    return l2.lords;
  },
  l2Provider: () => ({
    getClassHashAt: async (address: string) => {
      if (address === "0xfee") throw new Error("RPC unavailable");
      return address === "0xc011" ? LAB_CONTROLLER_CLASS : "0x456";
    },
    callContract: async () => [`0x${(10n ** 24n).toString(16)}`, "0x0"],
  }),
}));
vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));
const sessionWallet = vi.hoisted(() => ({ address: "0x4a1" as string | null, signedIn: true }));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({
    status: sessionWallet.signedIn ? "signed-in" : "anonymous",
    session: sessionWallet.signedIn
      ? { user: { id: "ysolde-id", realmsId: "realms-1", name: "Ysolde", address: sessionWallet.address } }
      : null,
  }),
}));
const defaultWallet = vi.hoisted(() => ({
  read: { wallet: null as DefaultWallet | null | undefined, failed: false, retry: () => {} },
}));
const player = vi.hoisted(() => ({ account: "0xa1" }));
const currentSeason = vi.hoisted(() => ({ game: 7 as number | null }));
const directoryGames = vi.hoisted(() => ({
  games: [] as {
    chainId: string;
    game_id: number;
    name: string;
    season_number?: number;
    mode: string;
    status: string;
    clock_scale?: number;
    quest_bonus_percent?: number | null;
    fragment_spends?: FragmentSpendCommand[];
    clock: { start_main_at: number; end_at: number };
    player_state?: {
      ancient_seal: boolean;
      welcome_pack: boolean;
      structures: never[];
      fragments: number | null;
    };
  }[],
  isKnown: true,
  isError: false,
  error: null as unknown,
  refetch: () => {},
}));
vi.mock("@/hooks/context/default-wallet", () => ({
  useDefaultWallet: () => defaultWallet.read,
  useOwnWallet: () => defaultWallet.read,
}));
const sounds = vi.hoisted(() => ({ play: vi.fn() }));
vi.mock("@/audio/sound-cues", async (original) => ({
  ...(await original<typeof import("@/audio/sound-cues")>()),
  playSound: sounds.play,
}));
const gameCommands = vi.hoisted(() => ({
  signer: { address: "0x5e1" },
  awaitBlock: vi.fn(),
  submitted: [] as { gameId: number; call: string; signer: unknown; itemKind?: string }[],
  answer: { status: "SUCCEEDED", block: 41 } as { status: "SUCCEEDED" | "REJECTED"; block: number | null } | Error,
  held: Promise.resolve() as Promise<void>,
  askReceipt:
    vi.fn<
      (
        rpc: unknown,
        world: string,
        hash: string,
      ) => Promise<{ hash: string; status: "SUCCEEDED" | "REJECTED"; block: number }>
    >(),
}));
vi.mock("@/shell/gameplay-signer", () => ({ gameplaySignerFor: async () => gameCommands.signer }));
vi.mock("@/init/bootstrap", () => ({
  attachGameClient: async (context: { gameId: number }) => {
    const call =
      (name: string) =>
      async ({ signer, itemKind }: { signer: unknown; itemKind?: string }) => {
        gameCommands.submitted.push({ gameId: context.gameId, call: name, signer, ...(itemKind && { itemKind }) });
        return { transaction_hash: "0x5ea1" };
      };
    return {
      setup: {
        systemCalls: { buy_seal: call("buy_seal"), buy_gift_seal: call("buy_gift_seal"), buy_item: call("buy_item") },
        network: { provider: { provider: {} } },
      },
      shard: { worldAddress: "0x1ab" },
      waitForAction: async (hash: string) => {
        await gameCommands.held;
        if (gameCommands.answer instanceof Error) throw gameCommands.answer;
        return { hash, ...gameCommands.answer, revertReason: "seal already held" };
      },
    };
  },
}));
vi.mock("@bibliothecadao/eternum/game-client", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/eternum/game-client")>()),
  waitForSettledActionReceipt: gameCommands.askReceipt,
}));
vi.mock("@/shell/herald", async (original) => ({
  ...(await original<typeof import("@/shell/herald")>()),
  useAwaitDirectoryBlock: () => gameCommands.awaitBlock,
  useCurrentSeason: () => currentSeason.game,
  useRealmsPlayer: () => ({ data: player.account }),
  useRecentResults: () => ({ isSuccess: true, isError: false, data: { games: [], failures: [] } }),
  useDirectory: () => ({
    data: directoryGames.isKnown ? { games: directoryGames.games } : undefined,
    isPending: !directoryGames.isKnown && !directoryGames.isError,
    isError: directoryGames.isError,
    error: directoryGames.error,
    refetch: directoryGames.refetch,
  }),
}));
vi.mock("@/runtime/world/shards", async (original) => ({
  ...(await original<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));
const season = vi.hoisted(() => ({ spendsFragments: true }));
vi.mock("@/shell/season", async (original) => ({
  ...(await original<typeof import("@/shell/season")>()),
  get SEASON_SPENDS_FRAGMENTS() {
    return season.spendsFragments;
  },
}));

const environment = vi.hoisted(() => ({ isDev: true }));
vi.mock("@/shell/frame/environment", async (original) => ({
  ...(await original<typeof import("@/shell/frame/environment")>()),
  get IS_DEV_ENVIRONMENT() {
    return environment.isDev;
  },
}));

import { splitLordsPayment } from "@realms-world/chain";
import {
  createIdentityClient,
  IdentityRequestError,
  type DefaultWallet,
  type ShopPaymentMethods,
} from "@realms-world/identity";
import {
  bundleForFragments,
  formatDollars,
  formatExact,
  RealmLevels,
  sharedWords,
  STORE_PRODUCTS,
} from "@bibliothecadao/types";
import {
  nativeFragmentConstants,
  REPEATABLE_SHOP_PACKS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACKS,
  shopItemKindsFor,
  shopPacksOffered,
  TransactionNoAnswerError,
} from "@bibliothecadao/eternum/game-client";
import { identityClient } from "@/hooks/context/identity-session";
import type { DirectoryGame } from "@/shell/herald";
import { DOLLARS_FLIGHT, holdOnce, SHOP_ITEM_FLIGHT } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce } from "@/hooks/store/use-seal-payment";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { FRAGMENTS_SHELF_PATH } from "@/shell/shop/fragments-route";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { type MomentRows, momentSnapshot } from "@/shell/lab/lab-moment-rows";
import { PAYMENT_IN_FLIGHT_KEY } from "@/shell/shop/payment-in-flight-key";
import { useConnectStore } from "@/shell/sign-in/connect";
import {
  buttonSaying,
  dialogIn,
  leaveLauncherPages,
  type LauncherPage,
  openLauncherPage,
  press,
  pressEscape,
  settled,
} from "@/testing/launcher-page";
import { COMPUTER_WINDOWS } from "@/testing/chat-beside";
import { sheetsSteppedBack } from "@/testing/sheet-history";
import { areApart, stoodAt } from "@/testing/stood-at";
import { launcherLayers } from "@/three/game-ui/game-layers";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { useMomentOffers } from "@/shell/shop/open-moment-packs";
import { words } from "@/ui/design-system/kit/words";
import { purchaseItems } from "@/ui/features/frontier/value/shop-items";
import { installWallet, StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";

import { LauncherChat } from "../windows/launcher-chat";
import { closeChat } from "../windows/place-dock";
import { InGameShopCheckoutHost } from "./pay/in-game-checkout";
import { nonEmpty } from "@/testing/non-empty";
import dev from "../../../../../contracts/common/addresses/dev.json";
import { shopRequestStep } from "../../../scripts/client-playtest/shop-request.mjs";
import { useHasNewOffer } from "./new-offers";
import { ShopView } from "./shop-view";

const WALLET = "0x4a1";
const REALMS_WALLET: DefaultWallet = {
  address: "0xd3f",
  credentialId: "credential-1",
  publicKeyX: "0x7",
  origin: "https://realms.test",
  rpId: "realms.test",
};
const WEI = 10n ** 18n;
const GAME = { chainId: "0x52", gameId: 7 };
const QUOTE_SPLIT = splitLordsPayment({ treasury: "0x7a", veLords: "0x91b" }, 2_750n * WEI);
const QUOTE = {
  id: "quote-1",
  lordsWei: String(2_750n * WEI),
  token: "0x10e5",
  treasury: "0x7a",
  treasuryWei: String(QUOTE_SPLIT.treasuryWei),
  veLords: "0x91b",
  veLordsWei: String(QUOTE_SPLIT.veLordsWei),
  expiresAt: Math.floor(Date.now() / 1000) + 600,
};
const LIVE_GAME = {
  chainId: GAME.chainId,
  game_id: GAME.gameId,
  name: "frontier-1795248000",
  season_number: 1,
  mode: "frontier",
  status: "Live",
  clock_scale: 1,
  quest_bonus_percent: 50,
  clock: { start_main_at: 100, end_at: 9_999_999_999 },
};

const SEAL_FRAGMENTS = nativeFragmentConstants.SEAL_FRAGMENTS;

const gameBeforeItsStart = (
  sealHeld: boolean,
  fragments: number,
  fragment_spends: FragmentSpendCommand[] = ["BuySeal", "BuyGiftSeal"],
) => ({
  ...LIVE_GAME,
  status: "Registration",
  clock: { start_main_at: 9_000_000_000, end_at: 9_999_999_999 },
  fragment_spends,
  player_state: { ancient_seal: sealHeld, welcome_pack: false, structures: [], fragments },
});

const inFlight = (payment: { quoteId: string; hash: string | null; fragments: number; rail: string }) =>
  JSON.stringify({ owner: null, nonce: null, expiresAt: null, at: 1, ...payment });

const KEPT = `${PAYMENT_IN_FLIGHT_KEY}:${player.account}`;
const LORDS_ROW = '[data-pay-token="lords"]';

const openShop = async (at = "/shop", width = 1440): Promise<LauncherPage> => {
  const opened = await openLauncherPage({ "/shop": <ShopView /> }, { at, width });
  if (directoryGames.isKnown)
    await settled(() => expect(opened.page.querySelectorAll("[data-loading]")).toHaveLength(0));
  return opened;
};

const turnTo = (page: Element, label: string) =>
  act(async () => {
    [...page.querySelectorAll<HTMLElement>('[role="tab"]')].find((tab) => tab.textContent === label)!.click();
  });

const priceOf = (page: Element, name: string) =>
  [...page.querySelectorAll<HTMLButtonElement>("[data-shop-page] button")].find((button) =>
    button.getAttribute("aria-label")?.startsWith(`${name}, `),
  );

const isPricedAt = (page: Element, name: string, price: string) =>
  priceOf(page, name)?.textContent?.endsWith(price) ?? false;

const buy = (page: Element, name: string) => act(async () => priceOf(page, name)!.click());

const buyFragments = async (page: Element, fragments = 500) => {
  await turnTo(page, words.shop.tabs.fragments);
  await buy(page, words.fragmentsPage.pack(fragments));
};

const wareLine = (page: Element, key: string) => page.querySelector<HTMLElement>(`[data-ware="${key}"]`)!;
const unfoldWare = (page: Element, key: string) => act(async () => wareLine(page, key).click());
const foldOf = (page: Element, key: string) => wareLine(page, key).closest("[data-row]")!;
const waresOn = (page: Element) =>
  [...page.querySelectorAll<HTMLElement>("[data-ware]")].map(({ dataset }) => dataset.ware!);
const itemKey = (kind: string) => `item-${kind}`;
const itemsOn = (page: Element) => waresOn(page).filter((key) => key.startsWith(itemKey("")));
const packsOn = (page: Element) => waresOn(page).filter((key) => key !== "seal" && !key.startsWith(itemKey("")));

const waysToClose = (page: Element) =>
  [...page.querySelectorAll("button")].filter(
    (button) => (button.getAttribute("aria-label") ?? button.textContent) === words.close,
  ).length;

const payTokens = (page: Element) => [...page.querySelectorAll<HTMLButtonElement>("[data-pay-token]")];

const payInLords = async (page: Element, cents = 500) => {
  const pay = words.fragmentsPage.payIn(cents, "LORDS");
  await settled(() => expect(buttonSaying(page, pay)?.disabled).toBe(false));
  await press(page, pay);
};

const kept = () => JSON.parse(localStorage.getItem(KEPT) ?? "null");

const rewardsIn = (root: Element | null, purchase: Parameters<typeof purchaseItems>[0], bonus: number | null) =>
  nonEmpty(purchaseItems(purchase, bonus)).every(
    ({ figure, label }) => root?.textContent?.includes(figure) && root.textContent.includes(label),
  );

const openInGame = async (): Promise<LauncherPage> =>
  openLauncherPage({ "/g/:chain/:game/:scene": <InGameShopCheckoutHost /> }, { at: "/g/0x52/7/map" });

const askInGame = (...request: Parameters<ReturnType<typeof useInGameShopCheckoutStore.getState>["open"]>) =>
  act(async () => useInGameShopCheckoutStore.getState().open(...request));

const delivers = (delivered: Awaited<ReturnType<typeof identityClient.payFragments>>) => {
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue(delivered);
  return vi.spyOn(identityClient, "payFragments").mockResolvedValue(delivered);
};

const pricesFragments = () =>
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({ fragments: 500, cents: 500, quote: QUOTE });

beforeEach(() => {
  player.account = "0xa1";
  directoryGames.games = [LIVE_GAME];
  vi.spyOn(identityClient, "shopPaymentMethods").mockImplementation(async () => paymentMethods.read);
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
});

afterEach(async () => {
  closeChat();
  useInGameShopCheckoutStore.getState().close();
  await leaveLauncherPages();
  sounds.play.mockClear();
  appChannel.current = "web";
  paymentMethods.read = { starknet: true, evm: null, stripe: null, layerswap: null };
  l2.lords = QUOTE.token;
  sessionWallet.address = WALLET;
  sessionWallet.signedIn = true;
  defaultWallet.read = { wallet: null, failed: false, retry: () => {} };
  season.spendsFragments = true;
  environment.isDev = true;
  currentSeason.game = 7;
  Object.assign(directoryGames, { games: [], isKnown: true, isError: false, error: null, refetch: () => {} });
  gameCommands.awaitBlock.mockReset();
  gameCommands.submitted = [];
  gameCommands.answer = { status: "SUCCEEDED", block: 41 };
  gameCommands.held = Promise.resolve();
  gameCommands.askReceipt.mockReset();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const openBesideChat = async (width = 1440, height = 900) => {
  const beside = (
    <>
      <ShopView />
      <LauncherChat />
    </>
  );
  const { page } = await openLauncherPage({ "/shop": beside }, { at: "/shop", width, height });
  await settled(() => expect(wareLine(page, "Welcome")).not.toBeNull());
  const strip = () => page.querySelector<HTMLElement>("[data-chat-strip]")!;
  return {
    page,
    strip,
    panel: () => page.querySelector<HTMLElement>("[data-shop-page]"),
    chat: () => page.querySelector<HTMLElement>("[data-chat-pane]"),
    pressChat: () => act(async () => strip().click()),
  };
};

const isUnfolded = (page: Element, key: string) => wareLine(page, key).getAttribute("aria-expanded") === "true";

it.each(COMPUTER_WINDOWS)(
  "gives the panel's place to the chat pressed last and comes back as it was, on a %ix%i window",
  async (width, height) => {
    const { page, strip, panel, chat, pressChat } = await openBesideChat(width, height);
    expect(areApart(stoodAt(strip()), stoodAt(panel()!))).toBe(true);
    await unfoldWare(page, "Welcome");
    await pressChat();
    await settled(() => expect(chat()).not.toBeNull());
    expect(panel()).toBeNull();
    await pressChat();
    await settled(() => expect(chat()).toBeNull());
    expect(isUnfolded(page, "Welcome")).toBe(true);
  },
);

it("comes back from the chat scrolled where the player left it, and opens a tab from its top", async () => {
  const { page, chat, pressChat } = await openBesideChat(1280, 680);
  await unfoldWare(page, "Welcome");
  const scrolled = () => wareLine(page, "Welcome").closest<HTMLElement>('[style*="translate"]')?.style.transform;
  const atTheTop = scrolled();
  const { left, top } = stoodAt(wareLine(page, "Welcome"));
  const at = { clientX: left + 10, clientY: top + 10 };
  wareLine(page, "Welcome").dispatchEvent(
    new WheelEvent("wheel", { deltaY: 60, ...at, bubbles: true, cancelable: true }),
  );
  launcherLayers.advance(10);
  const whereLeft = scrolled();
  expect(whereLeft).not.toBe(atTheTop);
  await pressChat();
  await settled(() => expect(chat()).not.toBeNull());
  await pressChat();
  await settled(() => expect(wareLine(page, "Welcome")).not.toBeNull());
  expect(scrolled()).toBe(whereLeft);
  await turnTo(page, words.shop.tabs.fragments);
  await turnTo(page, words.shop.tabs.packs);
  expect(scrolled()).toBe(atTheTop);
});

it("folds the chat for the Fragments shelf opened from the balance", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 120)];
  const { page, panel, chat, pressChat } = await openBesideChat();
  await pressChat();
  await settled(() => expect(chat()).not.toBeNull());
  await act(async () => page.querySelector<HTMLElement>(`a[href="${FRAGMENTS_SHELF_PATH}"]`)!.click());
  await settled(() => expect(chat()).toBeNull());
  expect(panel()).not.toBeNull();
});

it("keeps a payment's window and folds the chat opened over it", async () => {
  const { page, chat, pressChat } = await openBesideChat();
  await buy(page, words.shop.packs.Welcome);
  await settled(() => expect(dialogIn(page)).not.toBeNull());
  expect(stoodAt(dialogIn(page)!).left).toBeGreaterThan(1440 / 2);
  await pressChat();
  await settled(() => expect(chat()).toBeNull());
  expect(dialogIn(page)).not.toBeNull();
});

it("keeps the panel while an item's Fragments are being paid", async () => {
  let answer = () => {};
  gameCommands.held = new Promise<void>((resolve) => (answer = resolve));
  directoryGames.games = [gameBeforeItsStart(false, SHOP_ITEM_PRICE[LAST_ITEM], ["BuySeal", "BuyItem"])];
  const { page, panel, chat, pressChat } = await openBesideChat();
  await turnTo(page, words.shop.tabs.fragments);
  await unfoldWare(page, itemKey(LAST_ITEM));
  await press(page, words.shop.payFragments(SHOP_ITEM_PRICE[LAST_ITEM]));
  await settled(() => expect(gameCommands.submitted).toHaveLength(1));
  await pressChat();
  await settled(() => expect(chat()).toBeNull());
  expect(isUnfolded(page, itemKey(LAST_ITEM))).toBe(true);
  await act(async () => answer());
  await settled(() => expect(page.textContent).toContain(words.shop.itemBought(LAST_ITEM)));
  await pressChat();
  await settled(() => expect(chat()).not.toBeNull());
  expect(panel()).toBeNull();
});

it("turns to the Fragments shelf by pressing the balance", async () => {
  directoryGames.games = [
    { ...LIVE_GAME, player_state: { ancient_seal: false, welcome_pack: false, structures: [], fragments: 120 } },
  ];
  const { page } = await openShop();
  const shown = () => page.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  expect(shown()).toBe(words.shop.tabs.packs);
  await act(async () => page.querySelector<HTMLElement>(`a[href="${FRAGMENTS_SHELF_PATH}"]`)!.click());
  expect(shown()).toBe(words.shop.tabs.fragments);
});

it.each([1440, 820, 390, 360])("shelves every pack, bundle and supply the season sells, at %ipx", async (width) => {
  const { page } = await openShop("/shop", width);
  expect(isPricedAt(page, words.shop.pass, words.fragmentsPage.price(SEAL_PRICE_CENTS))).toBe(true);
  expect(page.querySelector("[data-shop-page] h2")?.textContent ?? null).toBe(width === 1440 ? words.app.shop : null);
  expect([...page.querySelectorAll("[data-shop-page] [data-cut-words]")].map((cut) => cut.textContent)).toEqual([]);
  const packs = ["Welcome", ...REPEATABLE_SHOP_PACKS] as const;
  expect(
    nonEmpty(packs).filter(
      (packId) => !isPricedAt(page, words.shop.packs[packId], words.fragmentsPage.price(SHOP_PACKS[packId].cents)),
    ),
  ).toEqual([]);
  await turnTo(page, words.shop.tabs.fragments);
  const bundles = Object.values(STORE_PRODUCTS);
  expect(
    nonEmpty(bundles).filter(
      ({ fragments, cents }) =>
        !isPricedAt(page, words.fragmentsPage.pack(fragments), words.fragmentsPage.price(cents)),
    ),
  ).toEqual([]);
  expect(
    nonEmpty(SHOP_ITEM_KINDS).filter(
      (kind) => !isPricedAt(page, words.shop.items[kind].name, formatExact(SHOP_ITEM_PRICE[kind])),
    ),
  ).toEqual([]);
});

it.each([
  ["no Blitz season was ever opened", null],
  ["the last Blitz season was another game's", GAME.gameId - 1],
])("sells no sword or shield and names no Blitz while %s", async (_, season) => {
  currentSeason.game = season;
  const { page } = await openShop("/shop", 390);
  expect(packsOn(page)).toEqual(["Welcome", ...shopPacksOffered(null, null)]);
  expect(packsOn(page)).not.toContain("SwordsShields5");
  expect(page.textContent).not.toContain(sharedWords.gameModeNames.blitz);
  await turnTo(page, words.shop.tabs.fragments);
  expect(itemsOn(page)).toEqual(shopItemKindsFor(null, GAME.gameId).map(itemKey));
  expect(itemsOn(page)).not.toContain(itemKey("Sword"));
  expect(itemsOn(page)).not.toContain(itemKey("Shield"));
  expect(page.textContent).not.toContain(sharedWords.gameModeNames.blitz);
});

const DAY = 86_400;
const EVERY_DAY = [0, 1, 2, 3, 4];
const playerWith = (moments: Partial<MomentRows>) => {
  const now = Math.floor(Date.now() / 1000);
  const sample: MomentRows = {
    gameId: GAME.gameId,
    player: player.account,
    home: 5,
    aspect: 2,
    castle: RealmLevels.Settlement,
    startsAt: now - 2 * DAY,
    endsAt: now + 20 * DAY,
    dayUnit: DAY,
    ...moments,
  };
  const answered: string[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const snapshot = momentSnapshot(sample, url);
    answered.push(...snapshot.models.map(({ model }) => model));
    return Response.json(snapshot);
  });
  return answered;
};
const ALWAYS = ["Welcome", ...shopPacksOffered(GAME.gameId, GAME.gameId)];

it.each<[string, Partial<MomentRows>, string[]]>([
  ["a castle at City", { castle: RealmLevels.City }, ["City"]],
  [
    "a castle at Empire that took its City pack",
    { castle: RealmLevels.Empire, claimed: ["City"] },
    ["Kingdom", "Empire"],
  ],
  ["a beaten Veil boss", { bossBeaten: true }, ["Boss"]],
  ["a Boon today", { boonDays: EVERY_DAY }, ["Boon"]],
])("puts the pack of %s first on the shelf", async (_, moments, opened) => {
  playerWith(moments);
  const { page } = await openShop("/shop", 390);
  await settled(() => expect(packsOn(page)).toEqual([...opened, ...ALWAYS]));
  expect(waresOn(page).slice(0, opened.length)).toEqual(opened);
});

it("says inside the Boon's pack that it closes with the Boon", async () => {
  playerWith({ boonDays: EVERY_DAY });
  const { page } = await openShop();
  await settled(() => expect(packsOn(page)).toContain("Boon"));
  await unfoldWare(page, "Boon");
  expect(foldOf(page, "Boon").textContent).toContain(words.shop.closesWithBoon);
});

const ShopDoor = ({ gameId }: { gameId: number }) => (
  <output
    data-marked={useHasNewOffer({ ...LIVE_GAME, game_id: gameId } as unknown as DirectoryGame)}
    data-read={useMomentOffers({ ...GAME, gameId }).data !== undefined}
  />
);
const isShopMarked = async (moments: Partial<MomentRows>) => {
  playerWith(moments);
  const door = <ShopDoor gameId={moments.gameId ?? GAME.gameId} />;
  const { page, leave } = await openLauncherPage({ "/": door }, { at: "/", land: false });
  await settled(() => expect(page.querySelector("[data-read=true]")).not.toBeNull());
  const marked = page.querySelector<HTMLElement>("[data-marked]")!.dataset.marked === "true";
  await leave();
  return marked;
};
const lookIntoTheShop = async (moments: Partial<MomentRows>, pack: string) => {
  playerWith(moments);
  const { page, leave } = await openShop();
  await settled(() => expect(packsOn(page)).toContain(pack));
  await leave();
};

it("marks the Shop from the moment a pack opens until the player has seen it there, each player apart", async () => {
  player.account = "0xc3";
  const city = { castle: RealmLevels.City };
  expect(await isShopMarked({})).toBe(false);
  expect(await isShopMarked(city)).toBe(true);
  await lookIntoTheShop(city, "City");
  expect(await isShopMarked(city)).toBe(false);
  expect(await isShopMarked({ ...city, bossBeaten: true })).toBe(true);
  player.account = "0xb2";
  expect(await isShopMarked(city)).toBe(true);
});

it("marks the Shop again for the pack of a later Boon day, and for the same pack in the next season's game", async () => {
  const boon = { boonDays: EVERY_DAY };
  await lookIntoTheShop(boon, "Boon");
  expect(await isShopMarked(boon)).toBe(false);
  expect(await isShopMarked({ ...boon, startsAt: Math.floor(Date.now() / 1000) - 3 * DAY })).toBe(true);
  expect(await isShopMarked({ ...boon, gameId: GAME.gameId + 1 })).toBe(true);
});

it.each<[string, Partial<MomentRows>]>([
  ["its moment has not come", {}],
  ["it was taken", { castle: RealmLevels.City, claimed: ["City"], boonDays: EVERY_DAY, boonsClaimed: EVERY_DAY }],
])("shows no pack of a moment when %s", async (_, moments) => {
  const answered = playerWith(moments);
  const { page } = await openShop("/shop", 390);
  await settled(() => expect(answered).toEqual(expect.arrayContaining(["BoonPackClaimed", "BoonDay"])));
  await settled(() => expect(packsOn(page)).toEqual(ALWAYS));
});

const closedPacksOn = (page: Element) =>
  [...page.querySelectorAll<HTMLElement>("[data-later]")].map(({ dataset }) => dataset.later!);

it.each(["de", "ru"] as const)("fits milestone pack names and requirements in %s", async (language) => {
  await chooseLanguage(language);
  try {
    playerWith({ castle: RealmLevels.City, claimed: ["City"] });
    const { page } = await openShop("/shop", 390);
    await settled(() => expect(closedPacksOn(page)).toContain("Boon"));
    expect([...page.querySelectorAll("[data-later] [data-cut-words]")].map((cut) => cut.textContent)).toEqual([]);
  } finally {
    await chooseLanguage("en");
  }
});

it("says when each pack not open yet opens, shows what it holds, and sells none of them", async () => {
  playerWith({ castle: RealmLevels.City, claimed: ["City"] });
  const { page } = await openShop();
  await settled(() => expect(closedPacksOn(page)).toEqual(["Kingdom", "Empire", "Boss", "Boon"]));
  for (const pack of ["Kingdom", "Empire", "Boss", "Boon"] as const) {
    const later = page.querySelector<HTMLElement>(`[data-later="${pack}"]`)!;
    expect(later.textContent).toContain(words.shop.packOpensWhen[pack]);
    expect(later.textContent).toContain(words.fragmentsPage.price(SHOP_PACKS[pack].cents));
    expect(rewardsIn(page, { kind: "pack", packId: pack }, null)).toBe(false);
    await act(async () => later.click());
    expect(rewardsIn(page, { kind: "pack", packId: pack }, null)).toBe(true);
    expect(dialogIn(page)).toBeNull();
    expect(priceOf(page, words.shop.packs[pack])).toBeUndefined();
    await act(async () => later.click());
  }
});

it("says what a first purchase gives before anything is paid", async () => {
  playerWith({});
  const { page } = await openShop();
  await settled(() => expect(page.querySelector("[data-shop-gift]")).not.toBeNull());
  expect(page.querySelector("[data-shop-gift]")!.textContent).toContain(words.shop.firstPurchase.line);
});

it("says the gift is on its way once a payment was delivered and the gift is not there yet", async () => {
  playerWith({});
  installWallet("argentX", { account: WALLET });
  pricesFragments();
  delivers({ state: "delivered", fragments: 500 });
  const { page } = await openShop();
  await buyFragments(page);
  await payInLords(page);
  await settled(() => expect(page.querySelector('[data-fragments-delivered="500"]')).not.toBeNull());
  await press(page, words.shop.collect);
  await turnTo(page, words.shop.tabs.packs);
  const gift = page.querySelector("[data-shop-gift]")!.textContent!;
  expect(gift).toContain(words.shop.firstPurchase.onItsWay);
  expect(gift).not.toContain(words.shop.firstPurchase.line);
});

it("no longer offers the first purchase's gift once it was received", async () => {
  playerWith({ giftReceived: true });
  const { page } = await openShop();
  await settled(() => expect(closedPacksOn(page)).not.toEqual([]));
  expect(page.querySelector("[data-shop-gift]")).toBeNull();
});

it("unfolds a moment's pack on what it holds, and its price opens the payment", async () => {
  pricesFragments();
  playerWith({ castle: RealmLevels.City });
  const { page } = await openShop();
  await settled(() => expect(packsOn(page)).toContain("City"));
  await unfoldWare(page, "City");
  expect(rewardsIn(foldOf(page, "City"), { kind: "pack", packId: "City" }, null)).toBe(true);
  expect(dialogIn(page)).toBeNull();
  await buy(page, words.shop.packs.City);
  expect(dialogIn(page)).not.toBeNull();
  await settled(() =>
    expect(identityClient.priceFragments).toHaveBeenCalledWith(GAME, { kind: "pack", packId: "City" }),
  );
});

it.each([
  [{ ancient_seal: true, welcome_pack: false }, words.shop.bonusHeld],
  [{ ancient_seal: true, welcome_pack: true }, words.shop.giftNote],
  [{ ancient_seal: false, welcome_pack: false }, null],
])("says on the Welcome Pack what a player holding %o already has", async (held, line) => {
  directoryGames.games = [{ ...LIVE_GAME, player_state: { ...held, structures: [], fragments: null } }];
  const { page } = await openShop();
  await unfoldWare(page, "Welcome");
  const welcome = foldOf(page, "Welcome").textContent!;
  const said = [words.shop.bonusHeld, words.shop.giftNote].filter((note) => welcome.includes(note));
  expect(said).toEqual(line === null ? [] : [line]);
});

it("pays Fragments as one transaction of two LORDS transfers, shows them delivered, and goes back to the shelf", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  const price = pricesFragments();
  const pay = delivers({ state: "delivered", fragments: 500 });
  const { page } = await openShop();
  await buyFragments(page);
  await payInLords(page);
  await settled(() => expect(page.querySelector('[data-fragments-delivered="500"]')).not.toBeNull());
  expect(price).toHaveBeenCalledWith(GAME, 500);
  expect(wallet.transactions()).toEqual([
    [
      { contract_address: QUOTE.token, entry_point: "transfer", calldata: [QUOTE.treasury, QUOTE.treasuryWei, "0"] },
      { contract_address: QUOTE.token, entry_point: "transfer", calldata: [QUOTE.veLords, QUOTE.veLordsWei, "0"] },
    ],
  ]);
  expect(pay).toHaveBeenCalledWith(QUOTE.id, "0xtx");
  expect(dialogIn(page)?.getAttribute("aria-label")).toBe(words.shop.fragmentsAdded);
  await press(page, words.shop.collect);
  expect(dialogIn(page)).toBeNull();
  expect(kept()).toBeNull();
});

it("keeps a linked Controller out of checkout while offering other ways to pay", async () => {
  sessionWallet.address = "0xc011";
  paymentMethods.read.stripe = { publishableKey: "pk_test" };
  const { page } = await openShop();
  await buyFragments(page);
  await settled(() => expect(page.textContent).toContain(words.wallet.controllerShop));
  expect(page.querySelector('[data-pay-wallet="payout"]')).toBeNull();
  expect(page.querySelector('[data-pay-wallet="stripe"]')).not.toBeNull();
});

it("keeps a payout wallet available without a migration claim when its class cannot be read", async () => {
  sessionWallet.address = "0xfee";
  paymentMethods.read.stripe = { publishableKey: "pk_test" };
  const { page } = await openShop();
  await buyFragments(page);
  await settled(() => expect(page.querySelector('[data-pay-wallet="payout"]')).not.toBeNull());
  expect(page.textContent).not.toContain(words.wallet.controllerShop);
});

it("pays from the Realms wallet first, and lists each wallet once behind Switch wallet", async () => {
  pricesFragments();
  defaultWallet.read = { wallet: REALMS_WALLET, failed: false, retry: () => {} };
  const { page, leave } = await openShop();
  await buyFragments(page);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.wallet.realmsWallet));
  await press(page, words.fragmentsPage.walletPay.switchWallet);
  const wallets = (root: Element) =>
    [...root.querySelectorAll("[data-pay-wallet]")].map((row) => row.getAttribute("data-pay-wallet"));
  await settled(() => expect(wallets(page)).toEqual(["realms", "payout"]));
  expect(dialogIn(page)?.textContent).toContain(
    words.shop.listed([words.fragmentsPage.pack(500), words.fragmentsPage.price(500)]),
  );
  await leave();

  sessionWallet.address = REALMS_WALLET.address;
  const { page: again } = await openShop();
  await buyFragments(again);
  await settled(() => expect(dialogIn(again)?.textContent).toContain(words.wallet.realmsWallet));
  await press(again, words.fragmentsPage.walletPay.switchWallet);
  await settled(() => expect(wallets(again)).toEqual(["realms"]));
});

it("shows what the wallet holds before the price answers, and opens the token once it does", async () => {
  installWallet("argentX", { account: WALLET, approves: false });
  let answer = (_price: Awaited<ReturnType<typeof identityClient.priceFragments>>) => {};
  vi.spyOn(identityClient, "priceFragments").mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { page } = await openShop();
  await buyFragments(page);
  const lords = () => page.querySelector<HTMLButtonElement>(LORDS_ROW);
  await settled(() => expect(lords()?.textContent).toContain(words.fragmentsPage.holds(1_000_000)));
  expect(nonEmpty(payTokens(page)).every(({ disabled }) => disabled)).toBe(true);
  await act(async () => answer({ fragments: 500, cents: 500, quote: QUOTE }));
  await settled(() => expect(lords()?.disabled).toBe(false));
});

it("says when a day's Fragments are bought already, and pays nothing", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  vi.spyOn(identityClient, "priceFragments").mockRejectedValue(new IdentityRequestError(429, "daily_cap"));
  const { page } = await openShop();
  await buyFragments(page);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.dailyCap));
  expect(payTokens(page)).toEqual([]);
  expect(wallet.transactions()).toEqual([]);
});

it.each(["game_ended", "game_not_found", "already_credited", "seal_already_held"] as const)(
  "says why the shop refused the price (%s), never its raw code, and offers no Try again",
  async (code) => {
    installWallet("argentX", { account: WALLET });
    vi.spyOn(identityClient, "priceFragments").mockRejectedValue(new IdentityRequestError(409, code));
    const { page } = await openShop();
    await buyFragments(page);
    await settled(() => expect(dialogIn(page)?.textContent).toContain(words.shop.refused[code]));
    expect(dialogIn(page)?.textContent).not.toContain(code);
    expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
  },
);

it("asks the wallet nothing until the player presses Pay", async () => {
  const wallet = installWallet("argentX", { account: WALLET });
  pricesFragments();
  delivers({ state: "delivered", fragments: 500 });
  const { page } = await openShop();
  await buyFragments(page);
  await settled(() => expect(buttonSaying(page, words.fragmentsPage.payIn(500, "LORDS"))?.disabled).toBe(false));
  expect(wallet.transactions()).toEqual([]);
  await payInLords(page);
  await settled(() => expect(wallet.transactions()).toHaveLength(1));
});

it("keeps a payment whose wallet answer was lost, and offers no second Pay for it", async () => {
  const lost = Promise.reject(new Error("the answer was lost"));
  lost.catch(() => {});
  const wallet = installWallet("argentX", { account: WALLET, signs: lost });
  pricesFragments();
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  const { page } = await openShop();
  await buyFragments(page);
  await payInLords(page);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.wallet.checkWallet));
  expect(dialogIn(page)?.textContent).not.toContain(words.fragmentsPage.safeToClose);
  expect(buttonSaying(page, words.fragmentsPage.payIn(500, "LORDS"))).toBeUndefined();
  expect(wallet.transactions()).toHaveLength(1);
  expect(kept()).toMatchObject({ quoteId: QUOTE.id, hash: null, nonce: "0x5" });
});

it("says a payment declined in the wallet was not made, and Try again offers it once more", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  installWallet("argentX", { account: WALLET, approves: false });
  pricesFragments();
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  const { page } = await openShop();
  await buyFragments(page);
  await payInLords(page);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.walletPay.declined));
  expect(kept()).toBeNull();
  await press(page, words.wallet.tryAgain);
  await settled(() => expect(buttonSaying(page, words.fragmentsPage.payIn(500, "LORDS"))?.disabled).toBe(false));
});

it("closes while the wallet is asked, keeps the payment, and shows it again instead of a second purchase", async () => {
  installWallet("argentX", { account: WALLET, signs: false });
  pricesFragments();
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  const { page } = await openShop();
  await buyFragments(page);
  await payInLords(page);
  await settled(() => expect(kept()).toMatchObject({ quoteId: QUOTE.id }));
  await pressEscape();
  expect(dialogIn(page)).toBeNull();
  await buyFragments(page, 100);
  expect(dialogIn(page)?.textContent).toContain(words.wallet.checkWallet);
  expect(payTokens(page)).toEqual([]);
});

it("follows a payment kept from before the page closed, asks again after a failed read, and reports nothing twice", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem(KEPT, inFlight({ quoteId: QUOTE.id, hash: "0xsent", fragments: 500, rail: "starknet" }));
  const pay = vi.spyOn(identityClient, "payFragments");
  const status = vi
    .spyOn(identityClient, "fragmentQuoteStatus")
    .mockRejectedValueOnce(new IdentityRequestError(503, "unavailable"))
    .mockResolvedValue({ state: "delivered", fragments: 500 });
  const { page } = await openShop();
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.checkoutFailed.check));
  expect(kept()).not.toBeNull();
  await press(page, words.wallet.tryAgain);
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(status.mock.calls).toEqual([[QUOTE.id], [QUOTE.id]]);
  expect(pay).not.toHaveBeenCalled();
  expect(kept()).toBeNull();
});

it("keeps a sent payment whose price expired until a second read delivers it", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem(KEPT, inFlight({ quoteId: QUOTE.id, hash: "sol-sig-1", fragments: 500, rail: "solana" }));
  vi.spyOn(identityClient, "externalQuoteStatus")
    .mockRejectedValueOnce(new IdentityRequestError(410, "quote_expired"))
    .mockResolvedValueOnce({ state: "delivered", fragments: 500 });
  const { page } = await openShop();
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.refused.quote_expired));
  expect(kept()).not.toBeNull();
  await press(page, words.wallet.tryAgain);
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  expect(kept()).toBeNull();
});

it("shows how many blocks an Ethereum payment has waited", async () => {
  localStorage.setItem(
    KEPT,
    inFlight({ quoteId: QUOTE.id, hash: `0x${"ab".repeat(32)}`, fragments: 500, rail: "evm" }),
  );
  vi.spyOn(identityClient, "externalQuoteStatus").mockResolvedValue({
    state: "delivering",
    progress: { confirmations: 2, needed: 3 },
  });
  const { page } = await openShop();
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.confirmingBlocks(2, 3)));
});

it.each([
  { rail: "starknet", hash: "0xdeadbeef", read: "fragmentQuoteStatus" },
  { rail: "evm", hash: `0x${"ab".repeat(32)}`, read: "externalQuoteStatus" },
] as const)("reads a $rail payment closed for a refund as a refund, though its amount is null", async (sent) => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem(KEPT, inFlight({ quoteId: QUOTE.id, hash: sent.hash, fragments: 500, rail: sent.rail }));
  const closed = createIdentityClient({
    apiUrl: "https://realms.test/api",
    fetch: async () =>
      Response.json({ error: "refund_due", refund: { token: QUOTE.token, wei: null } }, { status: 409 }),
  });
  vi.spyOn(identityClient, sent.read).mockImplementation(closed[sent.read]);
  const { page } = await openShop();
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.refused.refund_due));
  expect(dialogIn(page)?.textContent).not.toContain("refund_due");
  expect(buttonSaying(page, words.wallet.tryAgain)).toBeUndefined();
  await settled(() => expect(kept()).toBeNull());
});

it("offers to read the account's wallet again when its read failed", async () => {
  const retry = vi.fn();
  defaultWallet.read = { wallet: undefined, failed: true, retry };
  sessionWallet.address = null;
  const { page } = await openShop();
  await buyFragments(page);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.wallet.walletUnread));
  await press(page, words.wallet.tryAgain);
  expect(retry).toHaveBeenCalledOnce();
});

it("shows a pack's contents at the bonus of the link's own game, before paying and once delivered", async () => {
  const welcome = { kind: "pack", packId: "Welcome" } as const;
  installWallet("argentX", { account: WALLET });
  directoryGames.games = [LIVE_GAME, { ...LIVE_GAME, game_id: 99, quest_bonus_percent: 25 }];
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SHOP_PACKS.Welcome.cents,
    target: welcome,
    quote: QUOTE,
  });
  delivers({ state: "delivered", target: welcome });
  const { page } = await openShop(`/shop?chain=${GAME.chainId}&game=99`);
  await unfoldWare(page, "Welcome");
  expect(rewardsIn(foldOf(page, "Welcome"), welcome, 25)).toBe(true);
  expect(rewardsIn(foldOf(page, "Welcome"), welcome, 50)).toBe(false);
  await buy(page, words.shop.packs.Welcome);
  await payInLords(page, SHOP_PACKS.Welcome.cents);
  await settled(() => expect(page.querySelector('[data-fragments-delivered="pack"]')).not.toBeNull());
  expect(rewardsIn(dialogIn(page), welcome, 25)).toBe(true);
});

it("sells what the player holds as a gift, and shows the code of the Seal they give", async () => {
  const gift = { kind: "seal", gift: true } as const;
  directoryGames.games = [
    { ...LIVE_GAME, player_state: { ancient_seal: true, welcome_pack: true, structures: [], fragments: null } },
  ];
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({
    gifts: [
      {
        eventId: "bought:new",
        chainId: GAME.chainId,
        gameId: GAME.gameId,
        purchaseId: "1",
        kind: "seal",
        redeemed: false,
        redeemedAt: null,
        code: "NEWB2345",
      },
    ],
  });
  installWallet("argentX", { account: WALLET });
  const price = vi
    .spyOn(identityClient, "priceFragments")
    .mockResolvedValue({ fragments: 0, cents: SEAL_PRICE_CENTS, target: gift, quote: QUOTE });
  delivers({ state: "delivered", target: gift, giftEventId: "bought:new" });
  const { page } = await openShop();
  for (const key of ["seal", "Welcome"]) expect(wareLine(page, key).textContent).toContain(words.shop.giftNote);
  expect(priceOf(page, words.shop.giftOf(words.shop.packs.Welcome))?.disabled).toBe(false);
  await buy(page, words.shop.giftPass);
  await payInLords(page, SEAL_PRICE_CENTS);
  await settled(() => expect(page.querySelector('[data-gift-code="NEWB2345"]')).not.toBeNull());
  expect(price).toHaveBeenCalledWith(GAME, gift);
});

const sealFragments = (page: Element) => buttonSaying(page, words.shop.payFragments(SEAL_FRAGMENTS));
const isSealInDollars = (page: Element) =>
  isPricedAt(page, words.shop.pass, words.fragmentsPage.price(SEAL_PRICE_CENTS));

it.each([["BuySeal"], ["BuyGiftSeal"]] as const)(
  "offers a Seal for Fragments only as the game sells it, when it sells %s alone",
  async (sold) => {
    directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS, [sold])];
    const { page } = await openShop();
    await unfoldWare(page, "seal");
    for (const [label, command] of [
      [words.shop.forMe, "BuySeal"],
      [words.shop.asGift, "BuyGiftSeal"],
    ] as const) {
      await turnTo(foldOf(page, "seal"), label);
      expect(sealFragments(page) !== undefined, label).toBe(command === sold);
      expect(isSealInDollars(page)).toBe(true);
      expect(priceOf(page, words.shop.pass)?.disabled).toBe(false);
    }
  },
);

it.each([
  ["buy_seal", words.shop.forMe],
  ["buy_gift_seal", words.shop.asGift],
])("sends %s once for a double press, and sells again when the game confirms it", async (call, label) => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await turnTo(foldOf(page, "seal"), label);
  await act(async () => {
    const pay = sealFragments(page)!;
    pay.click();
    pay.click();
  });
  await settled(() => expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41));
  expect(gameCommands.submitted).toEqual([{ gameId: GAME.gameId, call, signer: gameCommands.signer }]);
  await settled(() => expect(sealFragments(page)?.disabled).toBe(false));
});

it("sells the Seal for Fragments only to a player holding its price", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS - 1)];
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  expect(sealFragments(page)?.disabled).toBe(true);
  expect(foldOf(page, "seal").textContent).toContain(words.shop.youHave(SEAL_FRAGMENTS - 1));
  expect(priceOf(page, words.shop.pass)?.disabled).toBe(false);
});

it("says on the shelf that the game refused a Seal, and takes another", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  gameCommands.answer = { status: "REJECTED", block: 41 };
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await press(page, words.shop.payFragments(SEAL_FRAGMENTS));
  await settled(() => expect(page.textContent).toContain(words.shop.passFailed));
  expect(gameCommands.awaitBlock).not.toHaveBeenCalled();
  expect(sealFragments(page)?.disabled).toBe(false);
  await act(() => paySealOnce(GAME.gameId, "buy_seal", async () => "0x3"));
  expect(page.textContent).not.toContain(words.shop.passFailed);
});

const sealPrice = (page: Element) => priceOf(page, words.shop.pass);

const expectSealHeld = async (page: Element, busy: string) => {
  for (const label of [words.shop.forMe, words.shop.asGift]) {
    await turnTo(foldOf(page, "seal"), label);
    expect(buttonSaying(foldOf(page, "seal"), busy)?.disabled).toBe(true);
    expect(sealFragments(page)).toBeUndefined();
    expect(sealPrice(page)?.disabled).toBe(true);
  }
};

const expectSealFree = async (page: Element) => {
  for (const label of [words.shop.forMe, words.shop.asGift]) {
    await turnTo(foldOf(page, "seal"), label);
    expect(sealFragments(page)?.disabled).toBe(false);
    expect(sealPrice(page)?.disabled).toBe(false);
  }
};

it("holds every Seal payment while one waits for its answer, through closing, leaving and coming back", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  gameCommands.answer = new TransactionNoAnswerError("0x5ea1");
  let give = (_status: "SUCCEEDED" | "REJECTED") => {};
  gameCommands.askReceipt.mockImplementation(
    (_rpc, _world, hash) => new Promise((resolve) => (give = (status) => resolve({ hash, status, block: 41 }))),
  );
  const { page, leave } = await openShop();
  await unfoldWare(page, "seal");
  await turnTo(foldOf(page, "seal"), words.shop.asGift);
  await press(page, words.shop.payFragments(SEAL_FRAGMENTS));
  await settled(() => expect(gameCommands.askReceipt).toHaveBeenCalledOnce());
  await expectSealHeld(page, words.shop.gifting);
  await unfoldWare(page, "seal");
  expect(sealPrice(page)?.disabled).toBe(true);
  await unfoldWare(page, "seal");
  await expectSealHeld(page, words.shop.gifting);
  await leave();

  const { page: back } = await openShop();
  await unfoldWare(back, "seal");
  await expectSealHeld(back, words.shop.gifting);
  await act(async () => give("SUCCEEDED"));
  await settled(() => expect(sealFragments(back)?.disabled).toBe(false));
  expect(gameCommands.submitted.map(({ call }) => call)).toEqual(["buy_gift_seal"]);
  expect(back.textContent).not.toContain(words.shop.giftFailed);
});

it("sells the Seal as a gift alone, on the line left open while the payment waits, once the Seal is theirs", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  gameCommands.answer = new TransactionNoAnswerError("0x5ea1");
  let give = () => {};
  gameCommands.askReceipt.mockImplementation(
    (_rpc, _world, hash) => new Promise((resolve) => (give = () => resolve({ hash, status: "SUCCEEDED", block: 41 }))),
  );
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await turnTo(foldOf(page, "seal"), words.shop.forMe);
  await press(page, words.shop.payFragments(SEAL_FRAGMENTS));
  await settled(() => expect(gameCommands.askReceipt).toHaveBeenCalledOnce());
  directoryGames.games = [gameBeforeItsStart(true, 0)];
  await act(async () => give());
  await settled(() => expect(priceOf(page, words.shop.giftPass)?.disabled).toBe(false));
  expect(priceOf(page, words.shop.pass)).toBeUndefined();
});

it("holds the Seal's payments, dollars too, while one sent in the match waits for its answer", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  let answer = () => {};
  const inGame = holdOnce("seal", GAME.gameId, "buy_seal", () => new Promise<void>((resolve) => (answer = resolve)));
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await expectSealHeld(page, words.shop.getting);
  await act(async () => {
    answer();
    await inGame;
  });
  await expectSealFree(page);
});

const SEAL_ORDER = { kind: "seal" } as const;
const packPrice = (page: Element) => priceOf(page, words.shop.packs.Welcome);

it("holds a supply's price and its payment while one waits for its answer", async () => {
  const kind = SHOP_ITEM_KINDS[0]!;
  const pay = words.shop.payFragments(SHOP_ITEM_PRICE[kind]);
  directoryGames.games = [gameBeforeItsStart(false, 10 * SHOP_ITEM_PRICE[kind], ["BuyItem"])];
  let answer = () => {};
  const inGame = holdOnce("shopItem", SHOP_ITEM_FLIGHT, kind, () => new Promise<void>((resolve) => (answer = resolve)));
  const { page } = await openShop();
  await turnTo(page, words.shop.tabs.fragments);
  await unfoldWare(page, `item-${kind}`);
  expect(priceOf(page, words.shop.items[kind].name)?.disabled).toBe(true);
  expect(buttonSaying(foldOf(page, `item-${kind}`), words.shop.getting)?.disabled).toBe(true);
  expect(buttonSaying(page, pay)).toBeUndefined();
  await act(async () => {
    answer();
    await inGame;
  });
  expect(priceOf(page, words.shop.items[kind].name)?.disabled).toBe(false);
  expect(buttonSaying(page, pay)?.disabled).toBe(false);
});

it.each([
  [words.shop.getting, SEAL_ORDER],
  [words.shop.gifting, { ...SEAL_ORDER, gift: true }],
])(
  "sells no Seal for Fragments while one paid in dollars is %s, and leads back to that payment",
  async (busy, target) => {
    directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
    vi.spyOn(identityClient, "stripePayment").mockResolvedValue({ state: "delivering" });
    const paid = JSON.parse(inFlight({ quoteId: "pi_1", hash: "pi_1", fragments: 0, rail: "stripe" }));
    localStorage.setItem(KEPT, JSON.stringify({ ...paid, target }));
    const { page } = await openShop();
    await pressEscape();
    await unfoldWare(page, "seal");
    await expectSealHeld(page, busy);
    expect(packPrice(page)?.disabled).toBe(false);
    await press(page, words.value.checkAgain);
    await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.deliveringItem));
    expect(gameCommands.submitted).toEqual([]);
  },
);

it("sells nothing in dollars, and no Seal for Fragments, while a wallet is still asked to pay for the Seal", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  const wallet = Promise.withResolvers<void>();
  const line = words.wallet.checkWallet;
  const asked = holdOnce("dollars", DOLLARS_FLIGHT, { order: SEAL_ORDER, line }, () => wallet.promise);
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await expectSealHeld(page, words.shop.getting);
  expect(packPrice(page)?.disabled).toBe(true);
  expect(page.textContent).toContain(line);
  await act(async () => {
    wallet.resolve();
    await asked;
  });
  await expectSealFree(page);
  expect(packPrice(page)?.disabled).toBe(false);
});

it("holds the Seal while the bank is still asked about a card whose window was closed, and sells it again once declined", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 2 * SEAL_FRAGMENTS)];
  paymentMethods.read = { starknet: true, evm: null, stripe: { publishableKey: "pk_test_1" }, layerswap: null };
  const bank = Promise.withResolvers<{ error: { message: string } }>();
  const confirmPayment = vi.fn(() => bank.promise);
  const elements = () => ({ create: () => ({ mount: () => {}, unmount: () => {} }) });
  vi.stubGlobal("Stripe", () => ({ elements, confirmPayment }));
  vi.spyOn(identityClient, "createStripeIntent").mockResolvedValue({
    intentId: "pi_1",
    clientSecret: "pi_1_secret",
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
  });
  const { page } = await openShop();
  await buy(page, words.shop.pass);
  await settled(() => expect(page.querySelector('[data-pay-wallet="stripe"]')).not.toBeNull());
  await act(async () => page.querySelector<HTMLElement>('[data-pay-wallet="stripe"]')!.click());
  const card = () => document.querySelector<HTMLFormElement>("[data-stripe-checkout]");
  await settled(() => expect(card()?.querySelector<HTMLButtonElement>('[type="submit"]')?.disabled).toBe(false));
  const checkout = card()!.closest('[role="dialog"]')!;
  expect(checkout.getAttribute("aria-label")).toBe(words.fragmentsPage.stripeHeading);
  expect(checkout.querySelector("p")?.textContent).toBe(
    words.fragmentsPage.sealCardTitle + words.fragmentsPage.price(SEAL_PRICE_CENTS),
  );
  await act(async () => card()!.requestSubmit());
  expect(confirmPayment).toHaveBeenCalledOnce();
  expect(nonEmpty([...card()!.querySelectorAll("button")]).every(({ disabled }) => disabled)).toBe(true);
  await pressEscape();
  await settled(() => expect(card()).toBeNull());
  await unfoldWare(page, "seal");
  await expectSealHeld(page, words.shop.getting);
  expect(packPrice(page)?.disabled).toBe(true);
  await act(async () => bank.resolve({ error: { message: "declined" } }));
  await settled(() => expect(packPrice(page)?.disabled).toBe(false));
  await expectSealFree(page);
});

const supply = SHOP_ITEM_KINDS[0]!;
const supplyPrice = SHOP_ITEM_PRICE[supply];
const askSupply = async (page: Element, kind = supply) => {
  await turnTo(page, words.shop.tabs.fragments);
  await buy(page, words.shop.items[kind].name);
};
const supplyFold = (page: Element, kind = supply) => foldOf(page, itemKey(kind)).textContent;

it("buys a supply with Fragments as the game's own command, and says it was bought", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 12_431, ["BuyItem"])];
  const { page } = await openShop();
  await askSupply(page);
  expect(gameCommands.submitted).toEqual([]);
  await press(page, words.shop.payFragments(supplyPrice));
  await settled(() => expect(supplyFold(page)).toContain(words.shop.itemBought(supply)));
  expect(gameCommands.submitted).toEqual([
    { gameId: GAME.gameId, call: "buy_item", signer: gameCommands.signer, itemKind: supply },
  ]);
  expect(gameCommands.awaitBlock).toHaveBeenCalledWith(41);
});

it("keeps a supply's payment open when its price is pressed on a line already open", async () => {
  directoryGames.games = [gameBeforeItsStart(false, supplyPrice, ["BuyItem"])];
  const { page } = await openShop();
  await turnTo(page, words.shop.tabs.fragments);
  await unfoldWare(page, itemKey(supply));
  await buy(page, words.shop.items[supply].name);
  expect(buttonSaying(page, words.shop.payFragments(supplyPrice))?.disabled).toBe(false);
});

it("keeps the Seal's payment open in a store app when its price is pressed on a line already open", async () => {
  appChannel.current = "play";
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  await buy(page, words.shop.pass);
  expect(sealFragments(page)?.disabled).toBe(false);
});

it("says when the game refused a supply, and keeps its Buy", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  directoryGames.games = [gameBeforeItsStart(false, supplyPrice, ["BuyItem"])];
  gameCommands.answer = { status: "REJECTED", block: 41 };
  const { page } = await openShop();
  await askSupply(page);
  await press(page, words.shop.payFragments(supplyPrice));
  await settled(() => expect(supplyFold(page)).toContain(words.shop.itemFailed));
  expect(buttonSaying(page, words.shop.payFragments(supplyPrice))?.disabled).toBe(false);
});

it("offers a player short of Fragments the bundle that covers a supply, and opens its payment", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 0, ["BuyItem"])];
  const price = pricesFragments();
  const bundle = bundleForFragments(SHOP_ITEM_PRICE.OathReroll)!;
  const { page } = await openShop();
  await askSupply(page, "OathReroll");
  expect(supplyFold(page, "OathReroll")).toContain(words.shop.short(0, bundle.fragments, bundle.cents));
  await press(page, words.shop.getFragments(bundle.fragments, formatDollars(bundle.cents)));
  await settled(() => expect(price).toHaveBeenCalledWith(GAME, bundle.fragments));
});

it("asks which wallet only once the ways to pay are read, never over a token window already open", async () => {
  const read = Promise.withResolvers<ShopPaymentMethods>();
  vi.mocked(identityClient.shopPaymentMethods).mockReturnValue(read.promise);
  const price = pricesFragments();
  const { page } = await openInGame();
  await askInGame(GAME, 500, null);
  await settled(() =>
    expect(dialogIn(page)?.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe(
      words.fragmentsPage.walletPending,
    ),
  );
  expect(payTokens(page)).toEqual([]);
  expect(price).not.toHaveBeenCalled();
  await act(async () =>
    read.resolve({ starknet: true, evm: null, stripe: { publishableKey: "pk_test" }, layerswap: null }),
  );
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.methods.stripe));
  expect(price).not.toHaveBeenCalled();
});

it("sells nothing into a practice game its link names, and says why", async () => {
  directoryGames.games = [LIVE_GAME, { ...LIVE_GAME, game_id: 5, name: "testnet-1795248000" }];
  const price = vi.spyOn(identityClient, "priceFragments");
  const { page } = await openShop(`/shop?chain=${GAME.chainId}&game=5`);
  expect(page.textContent).toContain(words.fragmentsPage.refused.no_shop_outside_a_frontier_game);
  expect(priceOf(page, words.shop.pass)?.disabled).toBe(true);
  expect(priceOf(page, words.shop.packs.Welcome)?.disabled).toBe(true);
  await buyFragments(page, 100);
  expect(dialogIn(page)).toBeNull();
  expect(price).not.toHaveBeenCalled();
});

it("keeps the shelf shown and unsold off season", async () => {
  directoryGames.games = [{ ...LIVE_GAME, name: "testnet-1795248000" }];
  const { page } = await openShop();
  expect(page.textContent).toContain(words.fragmentsPage.noLiveSeason);
  expect(priceOf(page, words.shop.pass)?.disabled).toBe(true);
});

it("says no season is closed while the games are still being read", async () => {
  directoryGames.isKnown = false;
  const { page } = await openShop();
  expect(page.querySelector(`[role="status"][aria-label="${words.homeStep.loading}"]`)).not.toBeNull();
  expect(page.textContent).not.toContain(words.fragmentsPage.noLiveSeason);
});

it("keeps selling the games it knows when a later read of them fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(directoryGames, { isError: true, error: new Error("502") });
  const { page } = await openShop("/shop", 390);
  expect(packsOn(page)).toEqual(ALWAYS);
  expect(priceOf(page, words.shop.packs.Welcome)?.disabled).toBe(false);
});

it("says the season could not be read rather than that none is live, and reads it again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const refetch = vi.fn();
  Object.assign(directoryGames, { isKnown: false, isError: true, error: new Error("502"), refetch });
  const { page } = await openShop();
  expect(page.textContent).not.toContain(words.fragmentsPage.noLiveSeason);
  await press(page, words.tryAgain);
  expect(refetch).toHaveBeenCalledOnce();
});

it.each(["play", "app-store"] as const)(
  "shows no dollar price in the %s app, and still sells for Fragments",
  async (channel) => {
    appChannel.current = channel;
    directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS)];
    const { page } = await openShop();
    expect(page.textContent).toContain(words.fragmentsPage.webCheckoutOnly);
    expect(page.textContent).not.toContain("$");
    expect(packsOn(page)).toEqual([]);
    expect(page.querySelectorAll("[data-fragment-bundle]")).toHaveLength(0);
    await buy(page, words.shop.pass);
    expect(isSealInDollars(page)).toBe(false);
    expect(sealFragments(page)?.disabled).toBe(false);
    expect(page.textContent).not.toContain("$");
  },
);

it("tells a player short of the Seal's Fragments what they hold where dollars are not sold", async () => {
  appChannel.current = "play";
  directoryGames.games = [gameBeforeItsStart(false, SEAL_FRAGMENTS - 1)];
  const { page } = await openShop();
  await unfoldWare(page, "seal");
  expect(foldOf(page, "seal").textContent).toContain(words.shop.youHave(SEAL_FRAGMENTS - 1));
  expect(sealFragments(page)?.disabled).toBe(true);
  expect(page.textContent).not.toContain("$");
});

it.each([590, 740])("takes a code from the shelf on a phone page %i px high", async (height) => {
  vi.stubGlobal("innerHeight", height);
  playerWith({});
  const { page } = await openShop("/shop", 360);
  await settled(() => expect(page.querySelector("[data-shop-gift]")).not.toBeNull());
  expect(buttonSaying(page, words.sealCode.haveCode)!.closest("[data-shop-page]")).not.toBeNull();
  await press(page, words.sealCode.haveCode);
  await settled(() => expect(dialogIn(page)?.querySelector("[data-code-entry]")).not.toBeNull());
});

it.each([1440, 390])(
  "shows the code reward and entry with a close button only on the phone, at %ipx",
  async (width) => {
    vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true, granted: "seal" });
    const { page } = await openShop("/shop?code=SEAL-1234", width);
    await settled(() => expect(buttonSaying(page, words.sealCode.redeem)?.disabled).toBe(false));
    await press(page, words.sealCode.redeem);
    await settled(() => expect(dialogIn(page)?.getAttribute("aria-label")).toBe(words.shop.sealYours));
    expect(waysToClose(page)).toBe(width === 390 ? 1 : 0);
    await press(page, words.shop.collect);
    await settled(() => expect(dialogIn(page)?.querySelector("[data-code-entry]")).not.toBeNull());
    expect(waysToClose(page)).toBe(width === 390 ? 1 : 0);
  },
);

it("sells nothing where the season takes no Fragments, and still takes a code", async () => {
  season.spendsFragments = false;
  const { page } = await openShop();
  expect(page.textContent).toContain(words.fragmentsPage.closedLine);
  expect(priceOf(page, words.shop.pass)).toBeUndefined();
  await press(page, words.sealCode.haveCode);
  await settled(() => expect(dialogIn(page)?.querySelector("[data-code-entry]")).not.toBeNull());
});

const OPENS_AT = Date.UTC(2027, 0, 7, 17) / 1000;

const calendarAnswers = (startsAt: number | null, season: number = FRONTIER_SEASON) => {
  environment.isDev = false;
  const phases = startsAt === null ? [] : [{ phase: "frontier", season, startsAt: new Date(startsAt * 1000) }];
  vi.stubGlobal("fetch", async () => Response.json({ phases }));
};

it.each([null, FRONTIER_SEASON - 1])(
  "keeps a purchase link closed before this season is announced (%s)",
  async (season) => {
    calendarAnswers(season === null ? null : 1, season ?? FRONTIER_SEASON);
    const { page } = await openShop("/shop?buy=seal", 390);
    await settled(() => expect(page.textContent).toContain(words.shop.untilOpening));
    const counter = stoodAt(page.querySelector<HTMLElement>("[data-shop-page]")!);
    const code = stoodAt(buttonSaying(page, words.sealCode.haveCode)!);
    expect(counter.foot).toBeGreaterThanOrEqual(code.foot);
    expect(counter.foot - code.foot).toBeLessThan(code.foot - code.top);
    expect(waresOn(page)).toHaveLength(0);
    expect(dialogIn(page)).toBeNull();
    await press(page, words.sealCode.haveCode);
    await settled(() => expect(dialogIn(page)?.querySelector("[data-code-entry]")).not.toBeNull());
  },
);

it("sells nothing before the season opens, says the day, and still takes a code", async () => {
  vi.setSystemTime(Date.UTC(2027, 0, 3));
  calendarAnswers(OPENS_AT);
  const { page } = await openShop();
  await settled(() => expect(page.textContent).toContain(words.shop.opensOn(OPENS_AT)));
  expect(priceOf(page, words.shop.pass)).toBeUndefined();
  await press(page, words.sealCode.haveCode);
  await settled(() => expect(dialogIn(page)?.querySelector("[data-code-entry]")).not.toBeNull());
});

it("still follows a payment already sent while the Shop is closed", async () => {
  calendarAnswers(null);
  localStorage.setItem(KEPT, inFlight({ quoteId: QUOTE.id, hash: "0xnext", fragments: 100, rail: "starknet" }));
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivering" });
  const { page } = await openShop();
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.safeToClose));
});

it("opens on production once the current season has started", async () => {
  calendarAnswers(1);
  const { page } = await openShop();
  await settled(() =>
    expect(isPricedAt(page, words.shop.pass, words.fragmentsPage.price(SEAL_PRICE_CENTS))).toBe(true),
  );
});

it("sells nothing while the opening cannot be read, and reads it again", async () => {
  environment.isDev = false;
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
  const { page } = await openShop();
  await settled(() => expect(page.textContent).toContain(failureLine("season")));
  expect(priceOf(page, words.shop.pass)).toBeUndefined();
  calendarAnswers(1);
  await press(page, words.tryAgain);
  await settled(() =>
    expect(isPricedAt(page, words.shop.pass, words.fragmentsPage.price(SEAL_PRICE_CENTS))).toBe(true),
  );
});

const asVisitor = () => {
  sessionWallet.signedIn = false;
  sessionWallet.address = null;
};

const signIn = async ({ page, draw }: LauncherPage) => {
  useConnectStore.getState().close();
  await press(dialogIn(page)!, words.app.signIn);
  expect(useConnectStore.getState().request).toEqual({ next: null });
  sessionWallet.signedIn = true;
  sessionWallet.address = WALLET;
  await draw();
};

const shelfOf = (page: Element) => waresOn(page).map((key) => foldOf(page, key).textContent);

it("shows a visitor the shelf a player sees, prices included", async () => {
  const { page: asPlayer, leave } = await openShop();
  const shelf = nonEmpty(shelfOf(asPlayer));
  await leave();
  asVisitor();
  const { page } = await openShop();
  expect(shelfOf(page)).toEqual(shelf);
  expect(dialogIn(page)).toBeNull();
});

const LAST_ITEM = SHOP_ITEM_KINDS.at(-1)!;

it.each([
  ["the Seal", null, words.shop.pass, words.shop.pass, purchaseSummary({ kind: "seal" }).label],
  ["a pack", null, words.shop.packs.Welcome, words.shop.packs.Welcome, words.shop.packs.Welcome],
  [
    "a bundle",
    words.shop.tabs.fragments,
    words.fragmentsPage.pack(500),
    words.fragmentsPage.pack(500),
    words.fragmentsPage.pack(500),
  ],
] as const)("asks a visitor who presses %s to sign in, then opens its payment", async (_, tab, ware, asked, paid) => {
  directoryGames.games = [gameBeforeItsStart(false, 0, ["BuySeal", "BuyItem"])];
  asVisitor();
  const shop = await openShop();
  if (tab) await turnTo(shop.page, tab);
  await buy(shop.page, ware);
  expect(dialogIn(shop.page)?.getAttribute("aria-label")).toBe(asked);
  await signIn(shop);
  await settled(() => expect(dialogIn(shop.page)?.getAttribute("aria-label")).toBe(paid));
  await pressEscape();
  expect(dialogIn(shop.page)).toBeNull();
});

it("asks a visitor who presses an item to sign in, then opens that item's payment on the counter", async () => {
  directoryGames.games = [gameBeforeItsStart(false, SHOP_ITEM_PRICE[LAST_ITEM], ["BuySeal", "BuyItem"])];
  asVisitor();
  const shop = await openShop();
  await turnTo(shop.page, words.shop.tabs.fragments);
  await buy(shop.page, words.shop.items[LAST_ITEM].name);
  await signIn(shop);
  const pay = words.shop.payFragments(SHOP_ITEM_PRICE[LAST_ITEM]);
  await settled(() => expect(buttonSaying(foldOf(shop.page, itemKey(LAST_ITEM)), pay)?.disabled).toBe(false));
  expect(dialogIn(shop.page)).toBeNull();
});

it("opens a visitor's pack once after they sign in, and settles", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 0)];
  asVisitor();
  window.history.replaceState(null, "", "/shop");
  const shop = await openLauncherPage({ "/shop": <ShopView /> }, { at: "/shop", ownHistory: true });
  await settled(() => expect(priceOf(shop.page, words.shop.packs.Welcome)).toBeDefined());
  await buy(shop.page, words.shop.packs.Welcome);
  const readdress = window.history.replaceState.bind(window.history);
  const readdressed = vi.spyOn(window.history, "replaceState").mockImplementation((...to) => {
    if (readdressed.mock.calls.length > 50) throw new Error("the Shop never settles");
    readdress(...to);
  });
  await signIn(shop);
  await settled(() => expect(dialogIn(shop.page)?.getAttribute("aria-label")).toBe(words.shop.packs.Welcome));
  await settled(() => expect(window.location.search).toBe(""));
  await pressEscape();
  await shop.draw();
  expect(dialogIn(shop.page)).toBeNull();
  await sheetsSteppedBack();
  await settled(() => expect(window.location.search).toBe(""));
  const callsToSettle = readdressed.mock.calls.length;
  await shop.draw();
  await sheetsSteppedBack();
  expect(dialogIn(shop.page)).toBeNull();
  expect(window.location.search).toBe("");
  expect(readdressed).toHaveBeenCalledTimes(callsToSettle);
  readdressed.mockRestore();
});

const reload = async (shop: LauncherPage) => {
  await shop.leave();
  return openLauncherPage({ "/shop": <ShopView /> }, { at: "/shop", ownHistory: true });
};

it("takes the pack link off the shop entry only after Back has left the sign-in sheet", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 0)];
  pricesFragments();
  asVisitor();
  window.history.replaceState(null, "", "/shop?buy=pack-Welcome");
  const shop = await openLauncherPage({ "/shop": <ShopView /> }, { at: "/shop", ownHistory: true });
  await settled(() => expect(dialogIn(shop.page)).not.toBeNull());
  const back = vi.spyOn(window.history, "back").mockImplementationOnce(() => {});
  await signIn(shop);
  await settled(() => expect(back).toHaveBeenCalledOnce());
  const beforeBack = window.location.search;
  back.mockRestore();
  await act(async () => window.history.back());
  expect(beforeBack).toBe("?buy=pack-Welcome");
  await settled(() => expect(payTokens(shop.page).length).toBeGreaterThan(0));
  expect(window.location.search).toBe("");
  await pressEscape();
  await sheetsSteppedBack();
  expect(window.location.search).toBe("");
});

it.each(["visitor", "player"])("offers a %s's pack once: a reload and Back never offer it again", async (who) => {
  directoryGames.games = [gameBeforeItsStart(false, 0)];
  pricesFragments();
  if (who === "visitor") asVisitor();
  window.history.replaceState(null, "", "/shop?buy=pack-Welcome");
  const shop = await openLauncherPage({ "/shop": <ShopView /> }, { at: "/shop", ownHistory: true });
  await settled(() => expect(dialogIn(shop.page)).not.toBeNull());
  if (who === "visitor") await signIn(shop);
  await settled(() => expect(payTokens(shop.page).length).toBeGreaterThan(0));
  const again = await reload(shop);
  expect(window.location.search).toBe("");
  await settled(() => expect(priceOf(again.page, words.shop.packs.Welcome)?.disabled).toBe(false));
  expect(dialogIn(again.page)).toBeNull();
});

it.each(["seal", "pack-Welcome", "fragments-500", `item-${LAST_ITEM}`])(
  "asks for no payment by opening ?buy=%s, however often it is offered",
  async (wish) => {
    const wallet = installWallet("argentX", { account: WALLET });
    pricesFragments();
    const pay = delivers({ state: "delivered", fragments: 0 });
    directoryGames.games = [gameBeforeItsStart(false, SHOP_ITEM_PRICE[LAST_ITEM], ["BuySeal", "BuyItem"])];
    const isOffered = (page: Element) =>
      wish.startsWith("item") ? isUnfolded(page, wish) : dialogIn(page) !== null && payTokens(page).length > 0;
    const offer = async () => {
      const shop = await openShop(`/shop?buy=${wish}`);
      await settled(() => expect(isOffered(shop.page)).toBe(true));
      await shop.leave();
    };
    await offer();
    await offer();
    expect([wallet.transactions(), pay.mock.calls, gameCommands.submitted, kept()]).toEqual([[], [], [], null]);
  },
);

it.each([
  ["visitor", "buy=pack-Welcome"],
  ["visitor", "buy=seal"],
  ["visitor", "code=SEAL-1234"],
  ["player", "buy=pack-Welcome"],
  ["player", "buy=seal"],
  ["player", "buy=code"],
  ["player", "code=SEAL-1234"],
])("leaves the Shop by one Back once a %s closed the window of ?%s", async (who, wish) => {
  directoryGames.games = [gameBeforeItsStart(false, 0)];
  if (who === "visitor") asVisitor();
  window.history.pushState(null, "", "/before");
  window.history.pushState(null, "", `/shop?${wish}`);
  const shop = await openLauncherPage({ "/shop": <ShopView /> }, { at: "/shop", ownHistory: true });
  await settled(() => expect(dialogIn(shop.page)).not.toBeNull());
  await pressEscape();
  await sheetsSteppedBack();
  await settled(() => expect(window.location.search).toBe(""));
  expect(window.location.pathname).toBe("/shop");
  expect(dialogIn(shop.page)).toBeNull();
  await act(async () => window.history.back());
  await settled(() => expect(window.location.pathname).toBe("/before"));
});

it("offers a visitor only the items this game sells", async () => {
  directoryGames.games = [gameBeforeItsStart(false, 0, ["BuySeal"])];
  asVisitor();
  const { page } = await openShop();
  await turnTo(page, words.shop.tabs.fragments);
  expect(priceOf(page, words.shop.items[LAST_ITEM].name)!.disabled).toBe(true);
});

it("opens only what a visitor pressed once they closed the ask for a link's code", async () => {
  asVisitor();
  const shop = await openShop("/shop?code=SEAL-1234");
  await pressEscape();
  await buy(shop.page, words.shop.packs.Welcome);
  await signIn(shop);
  await settled(() => expect(dialogIn(shop.page)?.getAttribute("aria-label")).toBe(words.shop.packs.Welcome));
  expect(shop.page.querySelectorAll('[role="dialog"]')).toHaveLength(1);
});

it("keeps a link's code window shut once a player closed it before the shelf was read", async () => {
  directoryGames.isKnown = false;
  const shop = await openShop("/shop?code=SEAL-1234");
  await pressEscape();
  directoryGames.isKnown = true;
  await shop.draw();
  await settled(() => expect(priceOf(shop.page, words.shop.packs.Welcome)?.disabled).toBe(false));
  expect(dialogIn(shop.page)).toBeNull();
});

it("shows a player in the match the pack they pressed once, in its own window", async () => {
  const { page } = await openInGame();
  await askInGame(GAME, { kind: "pack", packId: "Welcome" }, null);
  const [first] = nonEmpty(purchaseItems({ kind: "pack", packId: "Welcome" }, null));
  await settled(() => expect(dialogIn(page)?.textContent?.split(first!.figure)).toHaveLength(2));
});

it("names what a visitor pressed in the match while it asks them to sign in", async () => {
  asVisitor();
  const { page } = await openInGame();
  await askInGame(GAME, { kind: "pack", packId: "Welcome" }, null);
  expect(dialogIn(page)?.getAttribute("aria-label")).toBe(words.shop.packs.Welcome);
  expect(buttonSaying(dialogIn(page)!, words.app.signIn)).toBeDefined();
});

it("forgets what a visitor pressed once they close the ask", async () => {
  asVisitor();
  const shop = await openShop();
  await buy(shop.page, words.shop.pass);
  await pressEscape();
  expect(dialogIn(shop.page)).toBeNull();
  sessionWallet.signedIn = true;
  await shop.draw();
  expect(dialogIn(shop.page)).toBeNull();
});

it.each(["/shop", "/shop?code=SEAL-1234"])("takes a visitor's code after they sign in, from %s", async (at) => {
  asVisitor();
  const shop = await openShop(at);
  if (at === "/shop") await press(shop.page, words.sealCode.haveCode);
  await signIn(shop);
  await settled(() => expect(dialogIn(shop.page)?.querySelector("[data-code-entry]")).not.toBeNull());
});

it("offers a visitor nothing to buy while no season is open", async () => {
  directoryGames.games = [];
  currentSeason.game = null;
  asVisitor();
  const { page } = await openShop();
  expect(page.textContent).toContain(words.fragmentsPage.noLiveSeason);
  const wares = [words.shop.pass, words.shop.packs.Welcome].map((name) => priceOf(page, name)!);
  expect(wares.map(({ disabled }) => disabled)).toEqual([true, true]);
});

it("keeps a visitor purchase link closed before pre-registration", async () => {
  calendarAnswers(null);
  asVisitor();
  const { page } = await openShop("/shop?buy=seal");
  await settled(() => expect(page.textContent).toContain(words.shop.untilOpening));
  expect(dialogIn(page)).toBeNull();
  expect(waresOn(page)).toHaveLength(0);
});

it("tells a visitor the day the Shop opens and sells nothing before it", async () => {
  vi.setSystemTime(Date.UTC(2027, 0, 3));
  calendarAnswers(OPENS_AT);
  asVisitor();
  const { page } = await openShop();
  await settled(() => expect(page.textContent).toContain(words.shop.opensOn(OPENS_AT)));
  expect(priceOf(page, words.shop.pass)).toBeUndefined();
  expect(dialogIn(page)).toBeNull();
});

it("goes back where the shop was opened from once the payment is delivered", async () => {
  localStorage.setItem(KEPT, inFlight({ quoteId: QUOTE.id, hash: "0xnext", fragments: 100, rail: "starknet" }));
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "delivered", fragments: 100 });
  const { page } = await openShop("/shop?chain=0x52&game=99&next=%2Fg%2F0x52%2F99%2Fmap");
  await settled(() => expect(page.querySelector("[data-fragments-delivered]")).not.toBeNull());
  await press(page, words.shop.collect);
  expect(page.querySelector("[data-where]")?.textContent).toBe("/g/0x52/99/map");
});

it.each([
  ["the Shop", openShop],
  ["the match", openInGame],
] as const)("names card payment only while the server offers it, opened from %s", async (where, open) => {
  const walletsOffered = async (stripe: typeof paymentMethods.read.stripe) => {
    paymentMethods.read = {
      starknet: true,
      evm: null,
      stripe,
      layerswap: { families: ["evm", "solana"], privyAppId: "privy-test-app" },
    };
    pricesFragments();
    const { page, leave } = await open();
    if (where === "the Shop") await buyFragments(page);
    else await askInGame(GAME, STORE_PRODUCTS["fragments-500"].fragments, null);
    if (!stripe) {
      await settled(() => expect(buttonSaying(page, words.fragmentsPage.walletPay.switchWallet)).toBeDefined());
      await press(page, words.fragmentsPage.walletPay.switchWallet);
    }
    await settled(() => expect(page.querySelector('[data-pay-wallet="payout"]')).not.toBeNull());
    const offered = [...page.querySelectorAll("[data-pay-wallet]")].map((row) => row.getAttribute("data-pay-wallet"));
    await leave();
    return offered;
  };
  expect(await walletsOffered({ publishableKey: "pk_test_1" })).toEqual(["stripe", "payout", "ethereum", "solana"]);
  expect(await walletsOffered(null)).toEqual(["payout", "ethereum", "solana"]);
});

it("reports and keeps a payment the wallet sends after the match's checkout closed, and shows it when it opens again", async () => {
  let sign = () => {};
  installWallet("argentX", { account: WALLET, signs: new Promise<void>((resolve) => (sign = resolve)) });
  vi.spyOn(identityClient, "priceFragments").mockResolvedValue({
    fragments: 0,
    cents: SEAL_PRICE_CENTS,
    target: { kind: "seal" },
    quote: QUOTE,
  });
  const report = delivers({ state: "delivering" });
  const { page } = await openInGame();
  await askInGame(GAME, { kind: "seal" }, null);
  await payInLords(page, SEAL_PRICE_CENTS);
  await settled(() => expect(kept()).toMatchObject({ quoteId: QUOTE.id, hash: null }));
  await pressEscape();
  expect(dialogIn(page)).toBeNull();
  await act(async () => sign());
  await settled(() => expect(kept()).toMatchObject({ quoteId: QUOTE.id, hash: "0xtx", target: { kind: "seal" } }));
  await settled(() => expect(report.mock.calls).toEqual([[QUOTE.id, "0xtx"]]));
  await askInGame(GAME, null, null);
  await settled(() => expect(dialogIn(page)?.textContent).toContain(words.fragmentsPage.deliveringItem));
});

it("opens nothing in a store's app from the match", async () => {
  appChannel.current = "app-store";
  const { page } = await openInGame();
  await askInGame(GAME, { kind: "seal" }, null);
  expect(dialogIn(page)).toBeNull();
});

it(
  "plays the playtest's wallet request: one LORDS transfer to dev's treasury, refused, and back on the shelf",
  {
    timeout: 20_000,
  },
  async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    l2.lords = dev.lords;
    const lordsWei = String(300n * WEI);
    const { lords: token, treasury } = dev;
    const quote = { ...QUOTE, token, treasury, lordsWei, treasuryWei: lordsWei, veLords: treasury, veLordsWei: "0" };
    vi.stubGlobal("starknet_argentX", undefined);
    vi.stubGlobal("fetch", async () => Response.json({ fragments: 0, cents: SHOP_PACKS.Rerolls10.cents, quote }));
    const priced = createIdentityClient({
      apiUrl: "https://identity.test",
      fetch: (...asked) => window.fetch(...asked),
    });
    vi.spyOn(identityClient, "priceFragments").mockImplementation(priced.priceFragments);
    vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
    const provoked = [
      '[error] wallet_payment_failed {error: "User abort"}',
      "[error] ERROR: Insufficient transaction data: found 7 V3 transactions",
    ];
    const evaluated = (expression: string) => {
      let answer: unknown;
      act(() => void (answer = window.eval(expression)));
      return answer;
    };
    const browser = {
      read: (expression: string) =>
        expression === "JSON.stringify(location.origin)"
          ? "https://play.dev-realms.party"
          : JSON.parse(String(evaluated(expression))),
      run: ([command]: string[]) => (command === "console" ? [...provoked, "[error] another failure"].join("\n") : ""),
    };
    const devTools = {
      send: async (_method: string, params?: { source: string }) => {
        if (params) evaluated(params.source);
      },
    };
    await openShop("/shop", 390);
    const played = await shopRequestStep.play({ browser, devTools, extraScreenshot: () => {} } as never);
    expect(shopRequestStep.verify({ played } as never)).toMatchObject({
      status: "completed",
      provokedErrors: provoked,
    });
  },
);
