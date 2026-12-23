import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  allowsWebCheckout: () => appChannel.current === "web",
}));
const signedInPlayer = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("@/shell/herald", async (original) => ({
  ...(await original<typeof import("@/shell/herald")>()),
  useRealmsPlayer: () => ({ data: signedInPlayer.current }),
}));

import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import { SEAL_PRICE_CENTS, SHOP_ITEM_PRICE, nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";

import { GameProvider } from "@/hooks/context/game-context";
import { labQuestRulesFact } from "@/lab/game/quest-scenario";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { useDeliveries } from "@/shell/shop/use-shop-checkout";
import * as activeGame from "@/sync/active-game-client";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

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
const GIFT_ROW = {
  model: "AccountPackClaimed",
  key: "0x91f7",
  value: { account: PLAYER, pack_id: "FirstPurchaseGift", claimed: true },
};

const settles = (outcome: { status: string; revertReason?: string }) =>
  vi.spyOn(activeGame, "requireActiveGameClient").mockReturnValue({
    waitForAction: async (hash: string) => ({ hash, block: 7, ...outcome }),
  } as unknown as ReturnType<typeof activeGame.requireActiveGameClient>);

const openShop = async (
  facts: object[] = [held(HELD)],
  {
    selling = true,
    systemCalls = {},
  }: { selling?: boolean | readonly FragmentSpendCommand[]; systemCalls?: object } = {},
) => {
  const store = transferArmies();
  store.applyFacts([labQuestRulesFact(), ...facts, ...sellingFragments(store, selling)] as never);
  const { page } = await openLauncherPage(
    {
      "/g/:chain/:game/:scene": (
        <GameProvider value={{ store, systemCalls } as never} account={{ address: PLAYER } as never}>
          <DrawnSheet place="page" />
          <MatchShop onClose={() => {}} />
        </GameProvider>
      ),
    },
    { at: PLACE, width: 390 },
  );
  return { page, store };
};

const shelf = (page: Element) => page.querySelector("[data-shop-page]")!;
const askedOf = () => useInGameShopCheckoutStore.getState().request;
const windowNamed = (page: Element, name: string) => page.querySelector(`[role="dialog"][aria-label="${name}"]`);
const supply = (page: Element) => page.querySelector('[data-shop-supply="StaminaRefill"]')!.textContent!;

beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
});

afterEach(async () => {
  await leaveLauncherPages();
  useInGameShopCheckoutStore.getState().close();
  useDeliveries.setState({}, true);
  appChannel.current = "web";
  signedInPlayer.current = null;
  localStorage.clear();
  vi.restoreAllMocks();
});

it("buys an item with the player's own signer, says it was bought, and counts what the game then holds", async () => {
  settles({ status: "SUCCEEDED" });
  const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
  const { page, store } = await openShop([held(HELD), itemHeld(2)], { systemCalls: { buy_item } });
  await press(shelf(page), words.shop.itemsHeading);
  expect(supply(page)).toContain(words.shop.heldCount(2));
  await press(shelf(page), words.shop.items.StaminaRefill.name);
  await press(page, words.shop.payFragments(SHOP_ITEM_PRICE.StaminaRefill));
  await settled(() => expect(windowNamed(page, words.shop.itemBought("StaminaRefill"))).not.toBeNull());
  expect(buy_item).toHaveBeenCalledWith({
    signer: expect.objectContaining({ address: PLAYER }),
    itemKind: "StaminaRefill",
    quantity: 1,
  });
  await act(async () => store.applyFacts([itemHeld(3)] as never));
  await settled(() => expect(supply(page)).toContain(words.shop.heldCount(3)));
});

it("says an item was not bought when the game refused it", async () => {
  settles({ status: "REJECTED", revertReason: "too few" });
  const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
  const { page } = await openShop([held(HELD)], { systemCalls: { buy_item } });
  await press(shelf(page), words.shop.itemsHeading);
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
  await settled(() => expect(page.querySelector("[data-shop-seal][data-owned]")).not.toBeNull());
  await press(shelf(page), words.shop.pass);
  await press(page, payFragments);
  await settled(() => expect(buy_gift_seal).toHaveBeenCalledOnce());
  expect(buy_seal).toHaveBeenCalledOnce();
});

it("asks this match's own checkout for a pack and for the Seal in dollars", async () => {
  const { page } = await openShop();
  await press(shelf(page), words.shop.packs.Welcome);
  expect(askedOf()).toMatchObject({
    game: { chainId: "0x1", gameId: 1 },
    selection: { kind: "pack", packId: "Welcome" },
  });
  await press(shelf(page), words.shop.pass);
  await press(page, words.fragmentsPage.pay(SEAL_PRICE_CENTS));
  expect(askedOf()).toMatchObject({ game: { chainId: "0x1", gameId: 1 }, selection: { kind: "seal" } });
});

it("reads the first purchase's gift from the game: offered, on its way once paid, and gone once received", async () => {
  signedInPlayer.current = PLAYER;
  const { page, store } = await openShop();
  const gift = () => page.querySelector("[data-shop-gift]")?.textContent;
  expect(gift()).toContain(words.shop.firstPurchase.line);
  await act(async () => useDeliveries.setState({ [PLAYER]: true }));
  await settled(() => expect(gift()).toContain(words.shop.firstPurchase.onItsWay));
  await act(async () => store.applyFacts([GIFT_ROW] as never));
  await settled(() => expect(gift()).toBeUndefined());
});

it("opens the checkout on its own only for a payment the player sent and the shop has not delivered", async () => {
  signedInPlayer.current = PLAYER;
  await openShop();
  expect(askedOf()).toBeNull();
  await leaveLauncherPages();
  localStorage.setItem(
    `realms.payment-in-flight:${PLAYER}`,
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
  expect(askedOf()).toMatchObject({ game: { chainId: "0x1", gameId: 1 }, selection: null });
});

it("sells nothing and still takes a code while the game sells no Fragments", async () => {
  const { page } = await openShop([held(15)], { selling: false });
  expect(shelf(page).textContent).toContain(words.fragmentsPage.closedLine);
  expect(page.querySelector("[data-shop-seal], [data-shop-pack], [data-shop-supply]")).toBeNull();
  expect(buttonSaying(shelf(page), words.sealCode.haveCode)?.disabled).toBe(false);
});

it("shows no dollar price in a store app, and still sells for Fragments", async () => {
  appChannel.current = "app-store";
  const { page } = await openShop();
  expect(shelf(page).textContent).not.toContain("$");
  expect(page.querySelector("[data-shop-gift], [data-shop-pack], [data-shop-pack-closed]")).toBeNull();
  await press(shelf(page), words.shop.items.StaminaRefill.name);
  const pay = buttonSaying(dialogIn(page) ?? page, words.shop.payFragments(SHOP_ITEM_PRICE.StaminaRefill));
  expect(pay?.disabled).toBe(false);
});

it("sells for Fragments only what the game's rules allow", async () => {
  const { page } = await openShop([held(HELD)], { selling: ["BuySeal"] });
  await press(shelf(page), words.shop.itemsHeading);
  expect(buttonSaying(shelf(page), words.shop.items.StaminaRefill.name)?.disabled).toBe(true);
});
