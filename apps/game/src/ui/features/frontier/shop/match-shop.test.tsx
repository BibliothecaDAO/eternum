import { chooseLanguage } from "@/language";
import { act } from "react";
import { onTestFinished, afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const build = { VITE_PUBLIC_ENVIRONMENT: "production" };
  for (const [key, value] of Object.entries(build)) vi.stubEnv(key, value);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

vi.mock("@/runtime/world/shards", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/world/shards")>()),
  requireOpenShard: async () => ({ url: "https://herald.test" }),
}));

import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import {
  nativeFragmentConstants,
  SEAL_PRICE_CENTS,
  SHOP_PACKS,
  SHOP_ITEM_PRICE,
} from "@bibliothecadao/eternum/game-client";
import { RealmLevels } from "@bibliothecadao/types";
import { fragmentGiftEventId } from "@realms-world/identity";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { GameProvider } from "@/hooks/context/game-context";
import { labQuestRulesFact } from "@/lab/game/quest-scenario";
import { realmsPlayerOf } from "@/shell/herald";
import { momentSnapshot, type MomentRows } from "@/shell/lab/lab-moment-rows";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import * as activeGame from "@/sync/active-game-client";
import { framePlaces } from "@/three/game-ui/frame-places";
import { forwardLayers, gameLayers } from "@/three/game-ui/game-layers";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { shopButton } from "../../../../../scripts/shop-button.mjs";
import { transferArmies } from "../army/transfer-fixture";
import { MatchShop } from "./match-shop";

const PLAYER = "0x111";
const PLACE = "/g/0x1/1/map";
const HELD = 1_500;

const held = (balance: number) => ({
  model: "Fragments",
  key: "0xf",
  value: { game_id: 1, account: PLAYER, balance: String(balance) },
});
const itemHeld = (count: number) => ({
  model: "AccountItem",
  key: "0x17e0",
  value: { game_id: 1, account: PLAYER, item_kind: "StaminaRefill", count },
});
const SEAL_ROW = { model: "Seal", key: "0x5ea1", value: { game_id: 1, account: PLAYER, granted_at: "1" } };

const REALMS_ID = "0xa1";
const GUARDIAN = {
  accountClassHash: "0x123",
  approver: "0x20b94f1f60aabd0d7538bc5d78b95829603d1c969220385992772be5283ca76",
};
const ACCOUNT = realmsPlayerOf(REALMS_ID, GUARDIAN as Parameters<typeof realmsPlayerOf>[1])!;
const DAY = 86_400;

const signsIn = (moments: Partial<MomentRows> = {}, answered: Promise<void> = Promise.resolve()) => {
  const session = { user: { id: "ysolde-id", realmsId: REALMS_ID, name: "Ysolde" } } as never;
  vi.spyOn(identityClient, "getSession").mockResolvedValue(session);
  useIdentitySessionStore.setState({ status: "signed-in", session, error: null });
  const now = Math.floor(Date.now() / 1000);
  const sample: MomentRows = {
    gameId: 1,
    player: ACCOUNT,
    home: 5,
    aspect: 2,
    castle: RealmLevels.City,
    startsAt: now - 2 * DAY,
    endsAt: now + 20 * DAY,
    dayUnit: DAY,
    ...moments,
  };
  const played = new Set<string>();
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "https://realms.test");
    if (url.pathname === "/api/guardian") return Response.json(GUARDIAN);
    if (url.host !== "herald.test") return new Response(null, { status: 404 });
    played.add(url.pathname);
    await answered;
    return Response.json(momentSnapshot(sample, url));
  });
  return played;
};

const settles = (outcome: { status: string; revertReason?: string }) =>
  vi.spyOn(activeGame, "requireActiveGameClient").mockReturnValue({
    waitForAction: async (hash: string) => ({ hash, block: 7, ...outcome }),
  } as unknown as ReturnType<typeof activeGame.requireActiveGameClient>);

const ShopSurface = ({ width }: { width: number }) => (
  <DrawnSheet place={useHudLayout() === "desktop" ? "sheet" : "page"} pageWidth={width} />
);

const openShop = async (
  facts: object[] = [held(HELD)],
  {
    selling = true,
    systemCalls = {},
    width = 390,
    ownHistory = false,
  }: {
    selling?: boolean | readonly FragmentSpendCommand[];
    systemCalls?: object;
    width?: number;
    ownHistory?: boolean;
  } = {},
) => {
  const store = transferArmies();
  store.applyFacts([labQuestRulesFact(), ...facts, ...sellingFragments(store, selling)] as never);
  const { page } = await openLauncherPage(
    {
      "/g/:chain/:game/:scene": (
        <GameProvider value={{ store, systemCalls } as never} account={{ address: PLAYER } as never}>
          <ShopSurface width={width} />
          <MatchShop onClose={() => {}} />
        </GameProvider>
      ),
    },
    { at: PLACE, width, ownHistory },
  );
  gameLayers.resize({ width, height: window.innerHeight });
  const leave = gameLayers.standIn(page);
  onTestFinished(leave);
  await act(async () => {
    forwardLayers.bring(gameLayers);
  });
  return { page, store };
};

const shelf = (page: Element) => page.querySelector("[data-shop-page]")!;
const askedOf = () => useInGameShopCheckoutStore.getState().request;
const windowNamed = (page: Element, name: string) => page.querySelector(`[role="dialog"][aria-label="${name}"]`);
const windowNames = (page: Element) =>
  [...page.querySelectorAll('[role="dialog"]')].map((dialog) => dialog.getAttribute("aria-label"));
const supply = (page: Element) => page.querySelector('[data-shop-supply="StaminaRefill"]')!.textContent!;

beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  vi.spyOn(configManager, "getSeasonConfig").mockReturnValue({ startMainAt: 0 } as never);
});

afterEach(async () => {
  await leaveLauncherPages();
  useInGameShopCheckoutStore.getState().close();
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([words.shop.tabs.packs, words.shop.tabs.fragments, words.shop.tabs.items])(
  "shows every name and price of %s whole on a 360 px phone",
  async (tab) => {
    const { page } = await openShop([held(HELD)], { width: 360 });
    await press(shelf(page), tab);
    expect(shelf(page).textContent).toMatch(/\d/);
    expect([...shelf(page).querySelectorAll("[data-cut-words]")].map((cut) => cut.textContent)).toEqual([]);
  },
);

it("keeps a production match closed for purchases before play opens", async () => {
  const startMainAt = Math.floor(Date.now() / 1000) + 3600;
  vi.mocked(configManager.getSeasonConfig).mockReturnValue({ startMainAt } as never);
  const { page } = await openShop([held(HELD)]);
  expect(shelf(page).textContent).toContain(words.shop.opensOn(startMainAt));
  expect(shelf(page).querySelector("[data-ware]")).toBeNull();
  expect(buttonSaying(shelf(page), words.sealCode.haveCode)?.disabled).toBe(false);
  expect(askedOf()).toBeNull();
});

it("keeps the tabs above the list that scrolls", async () => {
  const { page } = await openShop();
  const scrollers = [...shelf(page).querySelectorAll<HTMLElement>("*")].filter(
    ({ style }) => style.overflow === "clip",
  );
  const isInList = (inside: Element) => scrollers.some((scroller) => scroller.contains(inside));
  const tab = [...shelf(page).querySelectorAll('[role="tab"]')].find(
    ({ textContent }) => textContent === words.shop.tabs.packs,
  )!;
  const code = [...shelf(page).querySelectorAll("button")].find(
    ({ textContent }) => textContent === words.sealCode.haveCode,
  )!;
  expect([isInList(tab), isInList(code)]).toEqual([false, true]);
});

it("buys an item with the player's own signer, says it was bought, and counts what the game then holds", async () => {
  settles({ status: "SUCCEEDED" });
  const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
  const { page, store } = await openShop([held(HELD), itemHeld(2)], { systemCalls: { buy_item } });
  await press(shelf(page), words.shop.tabs.items);
  expect(supply(page)).toContain(words.shop.heldCount(2));
  await press(shelf(page), words.shop.items.StaminaRefill.name);
  await press(page, words.shop.payFragments(SHOP_ITEM_PRICE.StaminaRefill));
  await settled(() => expect(windowNamed(page, words.shop.itemBought("StaminaRefill"))).not.toBeNull());
  expect(buy_item).toHaveBeenCalledWith({
    signer: expect.objectContaining({ address: PLAYER }),
    itemKind: "StaminaRefill",
    quantity: 1,
  });
  await press(page, words.fragmentsPage.goBack);
  await act(async () => store.applyFacts([itemHeld(3)] as never));
  await settled(() => expect(supply(page)).toContain(words.shop.heldCount(3)));
});

it("says an item was not bought when the game refused it", async () => {
  settles({ status: "REJECTED", revertReason: "too few" });
  const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
  const { page } = await openShop([held(HELD)], { systemCalls: { buy_item } });
  await press(shelf(page), words.shop.tabs.items);
  await press(shelf(page), words.shop.items.StaminaRefill.name);
  await press(page, words.shop.payFragments(SHOP_ITEM_PRICE.StaminaRefill));
  await settled(() => expect(page.textContent).toContain(words.shop.itemFailed));
  expect(windowNamed(page, words.shop.itemBought("StaminaRefill"))).toBeNull();
});

it("buys the Seal for the player, then sells it only as a gift once the game holds it", async () => {
  settles({ status: "SUCCEEDED" });
  const buy_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const buy_gift_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
  const { page, store } = await openShop([held(HELD)], { systemCalls: { buy_seal, buy_gift_seal } });
  const payFragments = words.shop.payFragments(nativeFragmentConstants.SEAL_FRAGMENTS);
  await press(shelf(page), words.shop.pass);
  await press(page, payFragments);
  await settled(() => expect(windowNamed(page, words.shop.pass)).toBeNull());
  expect(buy_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });
  expect(buy_gift_seal).not.toHaveBeenCalled();
  await act(async () => store.applyFacts([SEAL_ROW] as never));
  const owned = () => page.querySelector("[data-shop-seal][data-owned]")?.textContent;
  await settled(() => expect(owned()).toContain(words.shop.owned));
  expect(owned()).toContain(words.shop.giftNote);
  expect(page.querySelector(shopButton(words.shop.pass))?.getAttribute("aria-label")).toContain(words.shop.giftNote);
  expect(owned()).toContain(words.fragmentsPage.price(SEAL_PRICE_CENTS));
  await press(shelf(page), words.shop.pass);
  await press(page, payFragments);
  await settled(() => expect(buy_gift_seal).toHaveBeenCalledOnce());
  expect(buy_seal).toHaveBeenCalledOnce();
});

it("shows a gift Seal's code in the open code window once it is made, without opening it again", async () => {
  settles({ status: "SUCCEEDED" });
  signsIn();
  const list = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const buy_gift_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
  const { page } = await openShop([held(HELD), SEAL_ROW], { systemCalls: { buy_gift_seal } });
  await settled(() => expect(buttonSaying(shelf(page), words.sealCode.haveCode)?.disabled).toBe(false));
  await press(shelf(page), words.shop.pass);
  await press(page, words.shop.payFragments(nativeFragmentConstants.SEAL_FRAGMENTS));
  await settled(() => expect(buy_gift_seal).toHaveBeenCalledOnce());
  const askedBeforeOpening = list.mock.calls.length;
  await press(shelf(page), words.sealCode.haveCode);
  await settled(() => expect(windowNames(page)).toContain(words.sealCode.haveCode));
  await settled(() => expect(list.mock.calls.length).toBeGreaterThan(askedBeforeOpening));
  expect(page.querySelectorAll("[data-gifted-code]")).toHaveLength(0);
  const made = {
    eventId: fragmentGiftEventId("0x1", 1, "1"),
    chainId: "0x1",
    gameId: 1,
    purchaseId: "1",
    kind: "seal" as const,
    redeemed: false,
    redeemedAt: null,
    code: "GAME2345",
  };
  list.mockResolvedValue({ gifts: [made] });
  await settled(() => expect(page.querySelectorAll('[data-gifted-code="GAME2345"]')).toHaveLength(1));
});

it("returns to the selected desktop shelf when checkout closes", async () => {
  window.history.replaceState(null, "", PLACE);
  const { page } = await openShop([held(HELD)], { width: 1440, ownHistory: true });
  const sheets = window.history.state.kitSheets;
  expect(sheets).toHaveLength(1);
  await press(shelf(page), words.shop.tabs.fragments);
  expect(window.history.state.kitSheets).toEqual(sheets);
  const bundle = () => shelf(page)?.querySelector<HTMLButtonElement>("[data-fragment-bundle]");
  const offer = bundle()!;
  const amount = Number(offer.dataset.fragmentBundle);
  await act(async () => offer.click());
  expect(askedOf()?.selection).toBe(amount);
  expect(shelf(page)).toBeNull();
  expect(framePlaces.partIn("sheet")).toBeFalsy();
  await act(async () => useInGameShopCheckoutStore.getState().close());
  expect(bundle()?.dataset.fragmentBundle).toBe(String(amount));
});

it("asks this match's own checkout for a pack and for the Seal in dollars", async () => {
  const { page } = await openShop();
  const pack = shelf(page).querySelector('[data-shop-pack="Welcome"]')?.textContent;
  expect(pack).toContain(words.fragmentsPage.pack(SHOP_PACKS.Welcome.fragments));
  expect(pack).toContain(words.fragmentsPage.price(SHOP_PACKS.Welcome.cents));
  await press(shelf(page), words.shop.packs.Welcome);
  expect(askedOf()).toMatchObject({
    game: { chainId: "0x1", gameId: 1 },
    selection: { kind: "pack", packId: "Welcome" },
  });
  await act(async () => useInGameShopCheckoutStore.getState().close());
  await press(shelf(page), words.shop.pass);
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  expect(askedOf()).toMatchObject({ game: { chainId: "0x1", gameId: 1 }, selection: { kind: "seal" } });
});

it.each(["de", "ru"] as const)(
  "shows each milestone pack and its opening condition on a narrow phone in %s",
  async (language) => {
    await chooseLanguage(language);
    try {
      signsIn();
      const { page } = await openShop(undefined, { width: 360 });
      await settled(() =>
        expect(page.querySelector('[data-shop-pack-closed="Boon"]')?.textContent).toContain(
          words.shop.packOpensWhen.Boon,
        ),
      );
      expect([...page.querySelectorAll("[data-shop-page] [data-cut-words]")].map((cut) => cut.textContent)).toEqual([]);
    } finally {
      await chooseLanguage("en");
    }
  },
);

it("offers the first purchase's gift and this game's milestone packs", async () => {
  const read = signsIn();
  const { page } = await openShop();
  const gift = () => page.querySelector("[data-shop-gift]")?.textContent;
  await settled(() => expect(gift()).toContain(words.shop.firstPurchase.line));
  expect([...read]).toEqual(["/games/1/snapshot"]);
  expect(page.querySelector('[data-shop-pack="City"]')).not.toBeNull();
  expect(page.querySelector('[data-shop-pack-closed="Kingdom"]')?.textContent).toContain(
    words.shop.packOpensWhen.Kingdom,
  );
});

it("shows no price until it knows the gift and packs above it, so nothing moves under a tap", async () => {
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  signsIn({}, answered);
  const { page } = await openShop();
  const rows = () =>
    [...page.querySelectorAll("[data-shop-gift], [data-shop-seal]")].map((row) =>
      Object.keys((row as HTMLElement).dataset),
    );
  expect(rows()).toEqual([]);
  answer();
  await settled(() =>
    expect(rows()).toEqual([expect.arrayContaining(["shopGift"]), expect.arrayContaining(["shopSeal"])]),
  );
});

it("opens the checkout on its own only for a payment the player sent and the shop has not delivered", async () => {
  signsIn();
  const { page } = await openShop();
  await settled(() => expect(page.querySelector("[data-shop-gift]")).not.toBeNull());
  expect(askedOf()).toBeNull();
  await leaveLauncherPages();
  localStorage.setItem(
    `realms.payment-in-flight:${ACCOUNT}`,
    JSON.stringify({
      quoteId: "quote-1",
      rail: "starknet",
      fragments: 500,
      owner: null,
      nonce: null,
      hash: "0xsent",
      expiresAt: null,
      at: 1,
    }),
  );
  await openShop();
  await settled(() => expect(askedOf()).toMatchObject({ game: { chainId: "0x1", gameId: 1 }, selection: null }));
});

it("answers the playtest's own press on the Seal's and an item's price", async () => {
  const { page } = await openShop();
  await act(async () => page.querySelector<HTMLButtonElement>(shopButton(words.shop.pass))!.click());
  await settled(() => expect(windowNames(page)).toContain(words.shop.pass));
  await press(page, words.fragmentsPage.goBack);
  await press(shelf(page), words.shop.tabs.items);
  const item = words.shop.items.OathReroll.name;
  await act(async () => page.querySelector<HTMLButtonElement>(shopButton(item))!.click());
  await settled(() => expect(windowNames(page)).toContain(item));
});

it("sells nothing and still takes a code while the game sells no Fragments", async () => {
  const { page } = await openShop([held(15)], { selling: false });
  expect(shelf(page).textContent).toContain(words.fragmentsPage.closedLine);
  expect(page.querySelector("[data-shop-seal], [data-shop-pack], [data-shop-supply]")).toBeNull();
  expect(buttonSaying(shelf(page), words.sealCode.haveCode)?.disabled).toBe(false);
});

it("sells for Fragments only what the game's rules allow", async () => {
  const { page } = await openShop([held(HELD)], { selling: ["BuySeal"] });
  await press(shelf(page), words.shop.tabs.items);
  expect(buttonSaying(shelf(page), words.shop.items.StaminaRefill.name)?.disabled).toBe(true);
});
