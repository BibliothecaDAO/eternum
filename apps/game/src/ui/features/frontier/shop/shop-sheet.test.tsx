import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => appChannel.current,
  allowsWebCheckout: () => appChannel.current === "web",
}));

const signedInPlayer = vi.hoisted(() => ({ current: null as string | null }));
vi.mock("@/shell/herald", async (original) => ({
  ...(await original<typeof import("@/shell/herald")>()),
  useRealmsPlayer: () => ({ data: signedInPlayer.current }),
}));

const settling = vi.hoisted(() => ({
  answer: null as Promise<object> | null,
  lost: null as Error | null,
  receipt: vi.fn(),
}));
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({
    shard: { worldAddress: "0x1ab" },
    setup: { network: { provider: { provider: { getTransactionReceipt: settling.receipt } } } },
    waitForAction: async (hash: string) => {
      if (settling.lost) throw settling.lost;
      return (await settling.answer) ?? { hash, block: 7, status: "SUCCEEDED" };
    },
  }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import {
  assertReleaseReadable,
  BEST_VALUE_PACK,
  GameOnOlderNumbersError,
  nativeFragmentConstants,
  packRetailCents,
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  shopPacksOffered,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_CONTENTS,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
  type ShopItemKind,
} from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import { IdentityRequestError } from "@realms-world/identity";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { GameProvider } from "@/hooks/context/game-context";
import { holdOnce } from "@/hooks/store/use-actions-in-flight";
import { paySealOnce } from "@/hooks/store/use-seal-payment";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { toast } from "@/ui/features/event-feed/notify";
import { wire } from "@/testing/frontier/facts";
import { labQuestRulesFact } from "@/lab/game/quest-scenario";
import { transferArmies } from "../army/transfer-fixture";
import { useAccountItemCount, purchaseItems } from "../value/shop-items";
import { useInGameShopCheckoutStore, DEFAULT_FRAGMENT_BUNDLE } from "@/shell/shop/in-game-checkout-store";
import { ShopCodeField, ShopSheet, ShopView, type ShopViewProps } from "./shop-sheet";
import { SHOP_TABS, type ShopTab } from "./shop-offers";
import { sharedWords, formatCharge, formatDollars, STORE_PRODUCTS } from "@bibliothecadao/types";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { NATIVE_RELEASES } from "../../../../../../../deploy/release/native-release";

const WELCOME_DAYS = SHOP_PACK_CONTENTS.Welcome.boostDays;

const PLAYER = "0x111";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  act(() => root.unmount());
  host.remove();
  appChannel.current = "web";
  signedInPlayer.current = null;
  localStorage.clear();
  settling.answer = null;
  settling.lost = null;
  settling.receipt.mockReset();
  vi.restoreAllMocks();
  await paySealOnce(1, "buy_seal", async () => null);
});

const text = () => host.textContent ?? "";
const PASS_PRICE = nativeFragmentConstants.SEAL_FRAGMENTS;
const buyCard = (target: string) => host.querySelector<HTMLButtonElement>(`[data-offer-buy="${target}"]`) ?? undefined;
const card = (offer: "seal" | "Welcome") => host.querySelector(`[data-shop-offer="${offer}"]`);
const priceOf = (target: string) =>
  [...(buyCard(target)?.querySelectorAll("[data-offer-price] > span") ?? [])].map((part) => part.textContent);
const confirmButton = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>("[data-shop-confirm] button")].find(
    (button) => button.textContent === label,
  );
const payFragments = (price: number) => confirmButton(wordTable.shop.payFragments(price));
const fragmentsPay = () => host.querySelector<HTMLButtonElement>('[data-shop-confirm] [data-shop-pay="fragments"]');
const primaryPay = () => host.querySelector<HTMLButtonElement>("[data-shop-confirm] footer button:last-of-type");
const pay = (price: number) => act(async () => payFragments(price)!.click());
const cancelConfirm = () => act(() => confirmButton(wordTable.cancel)!.click());
const sealFor = (label: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[data-shop-confirm] [role="tab"]')].find(
    (tab) => tab.textContent === label,
  )!;
const sealTakesFragments = () => {
  act(() => buyCard("seal")!.click());
  const me = payFragments(PASS_PRICE) !== undefined;
  act(() => sealFor(wordTable.shop.asGift).click());
  const gift = payFragments(PASS_PRICE) !== undefined;
  cancelConfirm();
  return { me, gift };
};
const tabs = () => [...host.querySelectorAll<HTMLButtonElement>('[data-shop-tabs] [role="tab"]')];
const panel = (key: ShopTab) => host.querySelector<HTMLElement>(`[data-shop-panel="${key}"]`);
const shownPanel = () => host.querySelector<HTMLElement>("[data-shop-panel]:not([hidden])")?.dataset.shopPanel;
const offersIn = (key: ShopTab) =>
  [...(panel(key)?.querySelectorAll("[data-offer-buy]") ?? [])].map((button) => button.getAttribute("data-offer-buy"));
const SEASON_OPEN_ROW = {
  model: "CurrentSeason",
  key: "0x5ea2",
  value: { family: GAME_FAMILIES.blitz, season_game_id: 1 },
};
const SEAL_ROW = { model: "Seal", key: "0x5ea1", value: { game_id: 1, account: PLAYER, granted_at: "1" } };

const view = (over: Partial<ShopViewProps>) => {
  const onBuy = vi.fn();
  const onBuyItem = vi.fn();
  const onDirectCheckout = vi.fn();
  const onBuyGiftSeal = vi.fn();
  const onGetFragments = vi.fn();
  act(() =>
    root.render(
      <ShopView
        place="page"
        fragments={340}
        glory={null}
        pass={{ held: false, onBuy }}
        questBonus={50}
        bonusNote={null}
        bag={{ StaminaRefill: 0, OathReroll: 0, FillRelics: 0, Sword: 0, Shield: 0 }}
        items={SHOP_ITEM_KINDS}
        packs={REPEATABLE_SHOP_PACKS}
        welcomeClaimed={false}
        buyingItem={null}
        boughtItem={null}
        sealPayment={{ sending: null, refused: null }}
        gifts={[]}
        onBuyItem={onBuyItem}
        onDirectCheckout={onDirectCheckout}
        onBuyGiftSeal={onBuyGiftSeal}
        code={<i data-code />}
        onGetFragments={onGetFragments}
        onClose={() => {}}
        {...over}
      />,
    ),
  );
  return { onBuy, onBuyItem, onDirectCheckout, onBuyGiftSeal, onGetFragments };
};

describe("the shop", () => {
  it("opens on Featured among its three tabs, and a tab pressed shows its own offers alone", () => {
    view({ fragments: 1_500 });
    expect(tabs().map((tab) => tab.textContent)).toEqual(SHOP_TABS.map((key) => wordTable.shop.tabs[key]));
    expect(shownPanel()).toBe("featured");
    for (const key of SHOP_TABS) {
      act(() =>
        tabs()
          .find((tab) => tab.dataset.tab === key)!
          .click(),
      );
      expect(shownPanel()).toBe(key);
      expect(tabs().find((tab) => tab.getAttribute("aria-selected") === "true")?.dataset.tab).toBe(key);
    }
  });

  it("shows the Welcome Pack and the Ancient Seal with their perks, supplies, every pack and every Fragment amount", () => {
    const { onGetFragments } = view({ bag: { StaminaRefill: 2, OathReroll: 1, FillRelics: 0, Sword: 0, Shield: 0 } });
    for (const perk of purchaseItems({ kind: "pack", packId: "Welcome" }, 50))
      expect(card("Welcome")?.textContent).toContain(perk.line);
    for (const perk of purchaseItems({ kind: "seal" }, 50)) expect(card("seal")?.textContent).toContain(perk.line);
    expect(card("Welcome")?.textContent).toContain(wordTable.shop.oncePerSeason);
    expect(card("seal")?.textContent).toContain(wordTable.shop.oncePerSeason);
    expect(card("seal")?.textContent).toContain(sharedWords.ancientSeal);
    expect(text()).not.toContain("Founder");
    expect(host.querySelector("[data-shop-items]")?.closest("section")?.querySelector("h3")?.textContent).toBe(
      wordTable.shop.gameSupplies,
    );
    expect(card("Welcome")?.querySelector("img")?.getAttribute("src")).toBe(shopPackArt("Welcome"));
    expect(card("seal")?.querySelector("img")?.getAttribute("src")).toBe(SEAL_ART_URL);
    expect(card("Welcome")?.textContent).toContain(formatDollars(packRetailCents("Welcome")));
    expect(card("Welcome")?.textContent).toContain(wordTable.shop.saveBadge(packSavingsPercent("Welcome")!));
    expect(host.querySelector("[data-code]")).not.toBeNull();
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(wordTable.shop.heldCount(2));
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).not.toContain(
      wordTable.shop.packCount(2),
    );
    expect([...host.querySelectorAll("[data-shop-item]")].map((el) => el.getAttribute("data-shop-item"))).toEqual([
      ...SHOP_ITEM_KINDS,
    ]);
    expect(
      [...panel("packs")!.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack")),
    ).toEqual([...REPEATABLE_SHOP_PACKS]);
    for (const packId of REPEATABLE_SHOP_PACKS) {
      expect(host.querySelector(`[data-shop-pack="${packId}"] img`)?.getAttribute("src")).toBe(shopPackArt(packId));
    }
    expect(
      [...host.querySelectorAll("[data-fragment-bundle]")].map((el) => Number(el.getAttribute("data-fragment-bundle"))),
    ).toEqual(Object.values(STORE_PRODUCTS).map((product) => product.fragments));

    act(() => buyCard("fragments:1000")!.click());
    expect(onGetFragments).toHaveBeenLastCalledWith(1_000);
  });

  it("offers a pack of season items only while a Blitz season is open, and never features one", () => {
    const offered = () =>
      [...panel("packs")!.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack"));
    view({ packs: shopPacksOffered(null) });
    expect(offered()).not.toContain("SwordsShields5");
    expect(offered()).toHaveLength(REPEATABLE_SHOP_PACKS.length - 1);
    expect(offered()).toContain(BEST_VALUE_PACK);
    view({ packs: shopPacksOffered(7) });
    expect(offered()).toEqual([...REPEATABLE_SHOP_PACKS]);
  });
  it("makes each offer one card that is the button, with its price on it, and no other button inside", () => {
    view({ fragments: 1_500, bag: { StaminaRefill: 2, OathReroll: 0, FillRelics: 0, Sword: 0, Shield: 0 } });
    expect(offersIn("featured")).toEqual(["pack:Welcome", "seal", `pack:${BEST_VALUE_PACK}`]);
    expect(offersIn("packs")).toEqual([
      ...SHOP_ITEM_KINDS.map((kind) => `item:${kind}`),
      ...REPEATABLE_SHOP_PACKS.map((packId) => `pack:${packId}`),
      ...Object.values(STORE_PRODUCTS).map((product) => `fragments:${product.fragments}`),
    ]);
    expect(offersIn("gifts")).toEqual([]);
    const cards = [...host.querySelectorAll<HTMLButtonElement>("[data-offer-buy]")];
    for (const button of cards) {
      expect(button.tagName).toBe("BUTTON");
      expect(button.querySelector("button")).toBeNull();
      expect(button.querySelector("[data-offer-price]")).not.toBeNull();
    }
    expect(priceOf("pack:Welcome")).toEqual([formatDollars(SHOP_PACK_PRICE_CENTS.Welcome)]);
    expect(priceOf("seal")).toEqual([formatCharge(PASS_PRICE), formatDollars(SEAL_PRICE_CENTS)]);
    for (const kind of SHOP_ITEM_KINDS) expect(priceOf(`item:${kind}`)).toEqual([formatCharge(SHOP_ITEM_PRICE[kind])]);
    for (const packId of REPEATABLE_SHOP_PACKS)
      expect(priceOf(`pack:${packId}`)).toEqual([formatDollars(SHOP_PACK_PRICE_CENTS[packId])]);
    for (const product of Object.values(STORE_PRODUCTS))
      expect(priceOf(`fragments:${product.fragments}`)).toEqual([formatDollars(product.cents)]);
  });

  it("pays a supply's missing Fragments with Glory in one tap: the Glory is turned first, then the supply is bought", async () => {
    const price = SHOP_ITEM_PRICE.StaminaRefill;
    const order: string[] = [];
    const spend = vi.fn(async (glory: number) => {
      order.push(`glory:${glory}`);
      return true;
    });
    const onBuyItem = vi.fn((kind: ShopItemKind) => order.push(`buy:${kind}`));
    view({ fragments: 40, glory: { held: price, spend }, onBuyItem });
    act(() => buyCard("item:StaminaRefill")!.click());
    await act(async () => confirmButton(wordTable.shop.payWithGlory(40, price - 40))!.click());
    expect(order).toEqual([`glory:${price - 40}`, "buy:StaminaRefill"]);
  });

  it("buys nothing when the Glory could not be turned, and offers no Glory it does not hold", async () => {
    const price = SHOP_ITEM_PRICE.StaminaRefill;
    const onBuyItem = vi.fn();
    view({ fragments: 40, glory: { held: price, spend: async () => false }, onBuyItem });
    act(() => buyCard("item:StaminaRefill")!.click());
    await act(async () => confirmButton(wordTable.shop.payWithGlory(40, price - 40))!.click());
    expect(onBuyItem).not.toHaveBeenCalled();
    expect(host.querySelector("[data-shop-confirm]")).toBeNull();
    view({ fragments: 40, glory: { held: price - 41, spend: async () => true }, onBuyItem });
    act(() => buyCard("item:StaminaRefill")!.click());
    expect(payFragments(price)?.disabled).toBe(true);
  });

  it("spends no Fragments on a tap: the Seal's and a supply's card ask first, showing the price, and Cancel spends nothing", () => {
    const { onBuy, onBuyItem, onDirectCheckout } = view({ fragments: 1_500 });
    act(() => buyCard("seal")!.click());
    expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.pass);
    expect(payFragments(PASS_PRICE)?.disabled).toBe(false);
    expect(confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))).toBeDefined();
    cancelConfirm();
    expect(host.querySelector("[data-shop-confirm]")).toBeNull();
    for (const kind of SHOP_ITEM_KINDS) {
      act(() => buyCard(`item:${kind}`)!.click());
      expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.items[kind].name);
      expect(payFragments(SHOP_ITEM_PRICE[kind])).toBeDefined();
      cancelConfirm();
    }
    expect(onBuy).not.toHaveBeenCalled();
    expect(onBuyItem).not.toHaveBeenCalled();
    expect(onDirectCheckout).not.toHaveBeenCalled();

    act(() => buyCard("seal")!.click());
    act(() => confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "seal" });
    expect(host.querySelector("[data-shop-confirm]")).toBeNull();
  });

  it("leads the Seal's confirm with its dollar price and offers its Fragments price beside it, for me, as a gift and once held", () => {
    const leadsWithDollars = () => {
      expect(primaryPay()?.textContent).toBe(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS));
      expect(primaryPay()?.dataset.kind).toBe("primary");
      expect(fragmentsPay()?.textContent).toBe(wordTable.shop.payFragments(PASS_PRICE));
      expect(fragmentsPay()?.dataset.kind).toBe("secondary");
    };
    view({ fragments: 1_500 });
    act(() => buyCard("seal")!.click());
    leadsWithDollars();
    act(() => sealFor(wordTable.shop.asGift).click());
    leadsWithDollars();
    cancelConfirm();

    view({ fragments: 1_500, pass: { held: true } });
    act(() => buyCard("gift:seal")!.click());
    leadsWithDollars();
  });

  it("asks For me or As a gift on the Seal's confirm step until the Seal is held, then sells only its gift", async () => {
    const { onBuy, onBuyGiftSeal, onDirectCheckout } = view({ fragments: 1_500 });
    act(() => buyCard("seal")!.click());
    expect(sealFor(wordTable.shop.forMe).getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("[data-shop-confirm]")?.textContent).not.toContain(wordTable.shop.giftNote);
    act(() => sealFor(wordTable.shop.asGift).click());
    expect(sealFor(wordTable.shop.asGift).getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.giftNote);
    expect(host.querySelector("[data-kit-sheet] [data-shop-confirm]")).toBeNull();
    act(() => confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))!.click());
    expect(onDirectCheckout).toHaveBeenLastCalledWith({ kind: "seal", gift: true });
    act(() => buyCard("seal")!.click());
    await pay(PASS_PRICE);
    expect(onBuy).toHaveBeenCalledOnce();
    expect(onBuyGiftSeal).not.toHaveBeenCalled();

    const held = view({ fragments: 1_500, pass: { held: true } });
    act(() => buyCard("gift:seal")!.click());
    expect(host.querySelector('[data-shop-confirm] [role="tab"]')).toBeNull();
    expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.giftPass);
    await pay(PASS_PRICE);
    expect(held.onBuyGiftSeal).toHaveBeenCalledOnce();
  });

  it("takes no second payment for the Seal, in Fragments or dollars, while one in Fragments is being sent", () => {
    for (const [sending, busy] of [
      [{ sealPayment: { sending: "buy_gift_seal", refused: null } }, wordTable.shop.gifting],
      [{ sealPayment: { sending: "buy_seal", refused: null } }, wordTable.shop.getting],
    ] as const) {
      view({ fragments: 1_500 });
      act(() => buyCard("seal")!.click());
      const { onDirectCheckout } = view({ fragments: 1_500, ...sending });
      for (const label of [wordTable.shop.forMe, wordTable.shop.asGift]) {
        act(() => sealFor(label).click());
        const dollars = confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS));
        expect(dollars?.disabled).toBe(true);
        act(() => dollars!.click());
        expect(fragmentsPay()?.disabled).toBe(true);
        expect(fragmentsPay()?.textContent).toContain(busy);
      }
      expect(onDirectCheckout).not.toHaveBeenCalled();
      cancelConfirm();
    }
  });

  const sealConfirmHeld = (busy: string, offer: "seal" | "gift:seal" = "seal") => {
    act(() => buyCard(offer)!.click());
    for (const label of offer === "seal" ? [wordTable.shop.forMe, wordTable.shop.asGift] : [null]) {
      if (label) act(() => sealFor(label).click());
      expect(fragmentsPay()?.disabled).toBe(true);
      expect(fragmentsPay()?.textContent).toContain(busy);
      expect(confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))?.disabled).toBe(true);
    }
    cancelConfirm();
  };

  it("holds the Seal's payments in game while a Seal payment from the app's Shop waits for its answer", async () => {
    let answer = () => {};
    const app = holdOnce("seal", 1, "buy_gift_seal", () => new Promise<void>((resolve) => (answer = resolve)));
    renderShop([{ model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }]);
    sealConfirmHeld(wordTable.shop.gifting);
    await act(async () => {
      answer();
      await app;
    });
    act(() => buyCard("seal")!.click());
    expect(payFragments(PASS_PRICE)?.disabled).toBe(false);
    expect(confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))?.disabled).toBe(false);
  });

  it("shows a Seal payment's refusal from the app's Shop on the game's Seal card, until a Seal payment goes through", async () => {
    await paySealOnce(1, "buy_gift_seal", () => Promise.reject(new Error("refused"))).catch(() => {});
    renderShop([{ model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }]);
    const card = () => host.querySelector('[data-shop-offer="seal"]')?.textContent;
    expect(card()).toContain(wordTable.shop.giftFailed);
    await act(() => paySealOnce(1, "buy_seal", async () => "0x3"));
    expect(card()).not.toContain(wordTable.shop.giftFailed);
  });

  it("holds a Seal payment in game, and the dollar one, until it is answered, and sends it once", async () => {
    const buy_gift_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
    let answer = (_outcome: object) => {};
    settling.answer = new Promise<object>((resolve) => (answer = resolve));
    renderShop(
      [SEAL_ROW, { model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "2500" } }],
      true,
      { buy_gift_seal },
    );
    act(() => buyCard("gift:seal")!.click());
    await act(async () => {
      payFragments(PASS_PRICE)!.click();
      await Promise.resolve();
    });
    sealConfirmHeld(wordTable.shop.gifting, "gift:seal");
    act(() => buyCard("gift:seal")!.click());
    act(() => fragmentsPay()!.click());
    expect(buy_gift_seal).toHaveBeenCalledOnce();
    cancelConfirm();
    await act(async () => {
      answer({ hash: "0x2", block: 7, status: "SUCCEEDED" });
      await settling.answer;
    });
    settling.answer = null;
    act(() => buyCard("gift:seal")!.click());
    expect(payFragments(PASS_PRICE)?.disabled).toBe(false);
  });

  it("holds the Fragment payment while the Fragments fall short, says how many more, and still takes dollars", () => {
    view({});
    act(() => buyCard("seal")!.click());
    expect(payFragments(PASS_PRICE)?.disabled).toBe(true);
    expect(payFragments(PASS_PRICE)?.closest("footer")).toBeNull();
    const dollars = confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS));
    expect(dollars?.disabled).toBe(false);
    expect(dollars?.closest("footer")).not.toBeNull();
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(wordTable.shop.short(340, 1_000, 1_000));
  });

  it("counts the Welcome Pack's five days of quest Fragments in its value, and marks only the best pack Best value", () => {
    view({});
    const welcome = nativeFragmentConstants;
    expect(packRetailCents("Welcome")).toBe(
      welcome.WELCOME_PACK_FRAGMENTS +
        welcome.WELCOME_PACK_REFILLS * SHOP_ITEM_PRICE.StaminaRefill +
        welcome.WELCOME_PACK_REROLLS * SHOP_ITEM_PRICE.OathReroll +
        welcome.WELCOME_PACK_DAILY_QUEST_FRAGMENTS * (welcome.WELCOME_PACK_BOOST_SECONDS / 86_400),
    );
    const best = [...host.querySelectorAll("[data-best]")];
    expect(best.map((el) => el.getAttribute("data-shop-pack"))).toEqual([BEST_VALUE_PACK]);
    expect(best[0]?.textContent).toContain(wordTable.shop.bestValue);
    for (const packId of REPEATABLE_SHOP_PACKS) {
      expect(packSavingsPercent(packId) ?? 0).toBeLessThanOrEqual(packSavingsPercent(BEST_VALUE_PACK) ?? 0);
    }
  });

  it("names every kind of item each pack holds, with its count, in the one list the cards and the checkout read", () => {
    for (const packId of SHOP_PACK_IDS) {
      const labels = purchaseItems({ kind: "pack", packId }, 50).map(({ label, figure }) => `${figure} ${label}`);
      for (const { kind, count } of SHOP_PACK_CONTENTS[packId].items) {
        expect(labels).toContain(`${wordTable.shop.packCount(count)} ${wordTable.shop.items[kind].name}`);
      }
    }
    const welcome = purchaseItems({ kind: "pack", packId: "Welcome" }, 50).map(({ line }) => line);
    expect(welcome).toEqual([
      wordTable.fragmentsPage.pack(nativeFragmentConstants.WELCOME_PACK_FRAGMENTS),
      wordTable.shop.itemCount("StaminaRefill", nativeFragmentConstants.WELCOME_PACK_REFILLS),
      wordTable.shop.itemCount("OathReroll", nativeFragmentConstants.WELCOME_PACK_REROLLS),
      wordTable.shop.benefit("+50%", wordTable.shop.questBonus(WELCOME_DAYS)),
      wordTable.shop.benefit(
        `+${nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS}`,
        wordTable.shop.questFragments(WELCOME_DAYS),
      ),
    ]);
  });

  it("words the Seal's and the Welcome Pack's daily quest benefits by one template, the season or the pack's own days", () => {
    const lines = (purchase: Parameters<typeof purchaseItems>[0]) =>
      purchaseItems(purchase, 50).map(({ line }) => line);
    expect(lines({ kind: "seal" }).slice(0, 2)).toEqual([
      wordTable.shop.benefit("+50%", wordTable.shop.questBonus(null)),
      wordTable.shop.benefit(
        `+${nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS}`,
        wordTable.shop.questFragments(null),
      ),
    ]);
    expect(lines({ kind: "pack", packId: "Welcome" }).slice(-2)).toEqual([
      wordTable.shop.benefit("+50%", wordTable.shop.questBonus(WELCOME_DAYS)),
      wordTable.shop.benefit(
        `+${nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS}`,
        wordTable.shop.questFragments(WELCOME_DAYS),
      ),
    ]);
    expect(WELCOME_DAYS * 86_400).toBe(nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS);
  });

  it("lists a pack's contents only when it holds more than one kind of item, so a ×10 pack says ×10 once", () => {
    view({});
    const expedition = host.querySelector('[data-shop-pack="Expedition"]')?.textContent ?? "";
    expect(expedition).toContain(wordTable.shop.packCount(nativeFragmentConstants.EXPEDITION_PACK_REFILLS));
    for (const packId of ["Refills10", "Rerolls10", "FillRelics10"] as const) {
      const tile = host.querySelector(`[data-shop-pack="${packId}"]`)?.textContent ?? "";
      expect(tile.split(wordTable.shop.packCount(10)).length - 1).toBe(1);
    }
  });

  it("offers cash-only packs with no global toggle, both cash and Fragments for the Ancient Seal, and Fragments-only singles", () => {
    const { onBuy, onBuyItem, onDirectCheckout } = view({ fragments: 0 });
    expect(host.querySelector("[data-shop-payment-toggle]")).toBeNull();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    act(() => buyCard("pack:Welcome")!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Welcome" });

    act(() => buyCard("seal")!.click());
    expect(payFragments(PASS_PRICE)?.disabled).toBe(true);
    act(() => confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "seal" });

    for (const packId of REPEATABLE_SHOP_PACKS) {
      act(() => buyCard(`pack:${packId}`)!.click());
      expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId });
    }

    for (const kind of SHOP_ITEM_KINDS) {
      expect(buyCard(`item:${kind}`)?.textContent).not.toContain("$");
      act(() => buyCard(`item:${kind}`)!.click());
      expect(payFragments(SHOP_ITEM_PRICE[kind])?.disabled).toBe(true);
      cancelConfirm();
    }

    expect(onBuy).not.toHaveBeenCalled();
    expect(onBuyItem).not.toHaveBeenCalled();
  });

  it("opens in-game checkout drawer state with active game context for a Fragment bundle, Direct Seal, and every Pack without leaving the game route", () => {
    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => buyCard(`fragments:${DEFAULT_FRAGMENT_BUNDLE}`)!.click());
    expect(host.querySelector("[data-opened]")).toBeNull();
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: DEFAULT_FRAGMENT_BUNDLE,
    });

    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => buyCard("fragments:1000")!.click());
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: 1_000,
    });

    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => buyCard("seal")!.click());
    act(() => confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))!.click());
    expect(host.querySelector("[data-opened]")).toBeNull();
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: { kind: "seal" },
    });

    for (const packId of SHOP_PACK_IDS) {
      useInGameShopCheckoutStore.getState().close();
      renderShop([SEASON_OPEN_ROW]);
      act(() => buyCard(`pack:${packId}`)!.click());
      expect(host.querySelector("[data-opened]")).toBeNull();
      expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
        game: { chainId: "0x1", gameId: 1 },
        selection: { kind: "pack", packId },
      });
    }
    useInGameShopCheckoutStore.getState().close();
  });

  it("opens the in-game checkout on its own only for a payment the player sent and the shop has not delivered", () => {
    useInGameShopCheckoutStore.getState().close();
    signedInPlayer.current = "0xpayer";
    renderShop([]);
    expect(useInGameShopCheckoutStore.getState().request).toBeNull();

    localStorage.setItem(
      "realms.payment-in-flight:0xpayer",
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
    renderShop([]);
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: null,
    });
    useInGameShopCheckoutStore.getState().close();
  });

  it("executes real BuySeal, BuyGiftSeal, and BuyItem commands end-to-end inside ShopSheet and surfaces failures", async () => {
    const buy_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
    const buy_gift_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
    const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
    const failed = vi.spyOn(toast, "failed").mockImplementation(() => "");

    renderShop([{ model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }], true, {
      buy_seal,
      buy_gift_seal,
      buy_item,
    });

    act(() => buyCard("seal")!.click());
    await act(async () => {
      payFragments(PASS_PRICE)!.click();
      await Promise.resolve();
    });
    expect(buy_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });

    await act(async () => buyCard("item:StaminaRefill")!.click());
    await act(async () => {
      payFragments(SHOP_ITEM_PRICE.StaminaRefill)!.click();
      await Promise.resolve();
    });
    expect(buy_item).toHaveBeenCalledWith({
      signer: expect.objectContaining({ address: PLAYER }),
      itemKind: "StaminaRefill",
      quantity: 1,
    });
    await vi.waitFor(() =>
      expect(host.querySelector('[data-shop-bought="StaminaRefill"]')?.textContent).toBe(
        wordTable.shop.itemBought("StaminaRefill"),
      ),
    );

    const boom = new Error("rpc failed");
    buy_item.mockRejectedValueOnce(boom);
    await vi.waitFor(() => expect(buyCard("item:OathReroll")?.disabled).toBe(false));
    await act(async () => buyCard("item:OathReroll")!.click());
    await act(async () => {
      payFragments(SHOP_ITEM_PRICE.OathReroll)!.click();
      await Promise.resolve();
    });
    expect(failed).toHaveBeenCalledWith(boom, wordTable.shop.itemFailed);

    renderShop(
      [SEAL_ROW, { model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }],
      true,
      { buy_gift_seal },
    );
    act(() => buyCard("gift:seal")!.click());
    expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.giftPass);
    await act(async () => {
      payFragments(PASS_PRICE)!.click();
      await Promise.resolve();
    });
    expect(buy_gift_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });
  });

  it("fails an in-game Seal or item only when the game refused it, and settles an unanswered one by its receipt", async () => {
    const buy_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
    const buy_item = vi.fn().mockResolvedValue({ transaction_hash: "0x3" });
    const failed = vi.spyOn(toast, "failed").mockImplementation(() => "");
    const refused = Promise.resolve({ hash: "0x1", block: 7, status: "REJECTED", revertReason: "seal already held" });
    const failedWith = (words: string) =>
      expect(failed).toHaveBeenLastCalledWith(expect.objectContaining({ rawRevertReason: "seal already held" }), words);
    renderShop([{ model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "5000" } }], true, {
      buy_seal,
      buy_item,
    });

    settling.answer = refused;
    act(() => buyCard("seal")!.click());
    await act(async () => payFragments(PASS_PRICE)!.click());
    await vi.waitFor(() => failedWith(wordTable.shop.passFailed));

    await vi.waitFor(() => expect(buyCard("item:StaminaRefill")?.disabled).toBe(false));
    await act(async () => buyCard("item:StaminaRefill")!.click());
    await act(async () => payFragments(SHOP_ITEM_PRICE.StaminaRefill)!.click());
    await vi.waitFor(() => failedWith(wordTable.shop.itemFailed));
    expect(failed).toHaveBeenCalledTimes(2);
    expect(host.querySelector("[data-shop-bought]")).toBeNull();

    settling.answer = null;
    settling.lost = new Error("Game client disposed");
    settling.receipt.mockResolvedValue({ block_number: 9 });
    act(() => buyCard("seal")!.click());
    await act(async () => payFragments(PASS_PRICE)!.click());
    await vi.waitFor(() => expect(settling.receipt).toHaveBeenCalledWith("0x1"));
    await vi.waitFor(() => expect(text()).not.toContain(wordTable.shop.passFailed));
    expect(failed).toHaveBeenCalledTimes(2);

    const buy_gift_seal = vi.fn().mockResolvedValue({ transaction_hash: "0x2" });
    renderShop(
      [SEAL_ROW, { model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "5000" } }],
      true,
      { buy_gift_seal },
    );
    settling.receipt.mockResolvedValue({
      block_number: 9,
      execution_status: "REVERTED",
      revert_reason: "seal already held",
    });
    act(() => buyCard("gift:seal")!.click());
    await act(async () => payFragments(PASS_PRICE)!.click());
    await vi.waitFor(() => failedWith(wordTable.shop.giftFailed));
    expect(buy_gift_seal).toHaveBeenCalledOnce();
  });

  it("buys individual items and a gift Ancient Seal with Fragments, routes packs to direct checkout, and marks the Welcome Pack owned", async () => {
    const { onBuyItem, onDirectCheckout, onBuyGiftSeal: giftBeforeHeld } = view({ fragments: 1_500 });
    act(() => buyCard("pack:Welcome")!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Welcome" });
    act(() => buyCard("item:FillRelics")!.click());
    await pay(SHOP_ITEM_PRICE.FillRelics);
    expect(onBuyItem).toHaveBeenCalledWith("FillRelics");
    act(() => buyCard("pack:Expedition")!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Expedition" });
    expect(buyCard("gift:seal")).toBeUndefined();
    act(() => buyCard("seal")!.click());
    act(() => sealFor(wordTable.shop.asGift).click());
    expect(host.querySelector("[data-shop-confirm]")?.textContent).toContain(wordTable.shop.giftPass);
    await pay(PASS_PRICE);
    expect(giftBeforeHeld).toHaveBeenCalledOnce();
    const held = view({ fragments: 1_500, pass: { held: true } });
    expect(priceOf("gift:seal")).toEqual([
      wordTable.shop.giftShort,
      formatCharge(PASS_PRICE),
      formatDollars(SEAL_PRICE_CENTS),
    ]);
    act(() => buyCard("gift:seal")!.click());
    await pay(PASS_PRICE);
    expect(held.onBuyGiftSeal).toHaveBeenCalledOnce();
    act(() => buyCard("gift:seal")!.click());
    act(() => confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))!.click());
    expect(held.onDirectCheckout).toHaveBeenCalledWith({ kind: "seal", gift: true });
    expect(SHOP_ITEM_PRICE.StaminaRefill).toBe(nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL);
    expect(SHOP_PACK_PRICE_CENTS.Refills10).toBe(nativeFragmentConstants.PACK_PRICE_REFILLS_10);

    const owned = view({
      fragments: 1_500,
      welcomeClaimed: true,
      gifts: [
        {
          eventId: "e1",
          chainId: "0x1",
          gameId: 1,
          purchaseId: "1",
          redeemed: false,
          redeemedAt: null,
          code: "GIFTABCD",
        },
        {
          eventId: "e2",
          chainId: "0x1",
          gameId: 1,
          purchaseId: "2",
          redeemed: true,
          redeemedAt: 100,
          code: "GIFTDONE",
        },
      ],
    });
    expect(card("Welcome")?.hasAttribute("data-owned")).toBe(true);
    expect(card("Welcome")?.textContent).toContain(wordTable.shop.owned);
    expect(buyCard("pack:Welcome")).toBeUndefined();
    expect(priceOf("gift:pack:Welcome")).toEqual([
      wordTable.shop.giftShort,
      formatDollars(SHOP_PACK_PRICE_CENTS.Welcome),
    ]);
    act(() => buyCard("gift:pack:Welcome")!.click());
    expect(owned.onDirectCheckout).toHaveBeenLastCalledWith({ kind: "pack", packId: "Welcome", gift: true });
    expect(host.querySelector('[data-gifted-code="GIFTABCD"]')?.textContent).toContain(wordTable.shop.giftCodeReady);
    expect(host.querySelector('[data-gifted-code="GIFTDONE"]')?.textContent).toContain(wordTable.shop.giftCodeUsed);
    expect(offersIn("gifts")).toEqual(["gift:pack:Welcome"]);
    expect(panel("gifts")?.querySelectorAll("[data-gifted-code]")).toHaveLength(2);
    expect(offersIn("featured")).toEqual(["seal", `pack:${BEST_VALUE_PACK}`]);
  });

  it("moves every offer held to Gifts, and drops Featured once nothing is left to get for oneself", () => {
    appChannel.current = "app-store";
    view({ fragments: 1_500, pass: { held: true }, welcomeClaimed: true });
    expect(tabs().map((tab) => tab.dataset.tab)).toEqual(["packs", "gifts"]);
    expect(shownPanel()).toBe("packs");
    expect(offersIn("gifts")).toEqual(["gift:seal"]);
    expect(panel("gifts")?.querySelector('[data-shop-offer="Welcome"]')?.hasAttribute("data-owned")).toBe(true);
  });

  it("only marks a gift code Copied when clipboard write succeeds and shows a failure notice when it rejects", async () => {
    const gift = {
      eventId: "e1",
      chainId: "0x1",
      gameId: 1,
      purchaseId: "1",
      redeemed: false,
      redeemedAt: null,
      code: "GIFTABCD",
    };
    const writeText = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    view({ fragments: 1_500, gifts: [gift] });
    const copyButton = () => [...host.querySelectorAll<HTMLButtonElement>('[data-gifted-code="GIFTABCD"] button')][0]!;

    await act(async () => {
      copyButton().click();
      await Promise.resolve();
    });
    expect(copyButton().textContent).toBe(wordTable.shop.copyCode);
    expect(host.querySelector("[data-gifted-codes]")?.textContent).toContain(wordTable.invite.copyFailed);

    await act(async () => {
      copyButton().click();
      await Promise.resolve();
    });
    expect(copyButton().textContent).toBe(wordTable.shop.copied);
    expect(host.querySelector("[data-gifted-codes]")?.textContent).not.toContain(wordTable.invite.copyFailed);
  });

  it("still shows what the bag holds when buying items is switched off", () => {
    view({ onBuyItem: null, bag: { StaminaRefill: 2, OathReroll: 0, FillRelics: 0, Sword: 0, Shield: 0 } });
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(wordTable.shop.heldCount(2));
    expect(buyCard("item:StaminaRefill")).toBeUndefined();
    expect(host.querySelector('[data-shop-item="StaminaRefill"] [data-offer-price]')).toBeNull();
    view({ onBuyItem: null });
    expect(host.querySelector("[data-shop-items]")).toBeNull();
  });

  it("omits a quest boost percentage on the Welcome Pack and the Seal while questBonus is unknown", () => {
    view({ questBonus: null });
    for (const perk of purchaseItems({ kind: "pack", packId: "Welcome" }, null))
      expect(card("Welcome")?.textContent).toContain(perk.line);
    expect(card("Welcome")?.textContent).not.toContain("+50%");
    expect(card("seal")?.textContent).not.toContain("+50%");
  });

  it("prices a gap below the smallest purchase at that purchase", () => {
    view({ fragments: 990 });
    act(() => buyCard("seal")!.click());
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(wordTable.shop.short(990, 100, 100));
  });

  it("tells an account whose Realm pays a smaller quest bonus what the Seal raises it to, beside the Seal's offer", () => {
    view({ bonusNote: wordTable.shop.bonusRaised(wordTable.questBonusHolders.realm, 25, 50) });
    expect(card("seal")?.textContent).toContain(wordTable.shop.bonusRaised(wordTable.questBonusHolders.realm, 25, 50));
    expect(priceOf("seal")).toContain(formatCharge(PASS_PRICE));
    act(() => buyCard("seal")!.click());
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(wordTable.shop.short(340, 1_000, 1_000));
    expect(payFragments(PASS_PRICE)).toBeDefined();
  });

  it("sends the purchase from the Seal's confirm step once the Fragments cover it", async () => {
    const { onBuy } = view({ fragments: 1_200 });
    act(() => buyCard("seal")!.click());
    expect(host.querySelector("[data-shop-short]")).toBeNull();
    await pay(PASS_PRICE);
    expect(onBuy).toHaveBeenCalledOnce();
  });

  it("offers no purchase, and still the code field, while it is not known whether the account holds the Ancient Seal", () => {
    view({ pass: null });
    expect(buyCard("seal")).toBeUndefined();
    expect(card("seal")?.querySelector("[data-offer-price]")).toBeNull();
    expect(host.querySelector("[data-code]")).not.toBeNull();
  });

  it("reads a held Ancient Seal from the account's Seal row: owned, its card sells its gift, and still a field for a Welcome code", () => {
    renderShop([SEAL_ROW]);
    expect(card("seal")?.hasAttribute("data-owned")).toBe(true);
    expect(card("seal")?.textContent).toContain(wordTable.shop.owned);
    expect(card("seal")?.textContent).not.toContain(wordTable.shop.oncePerSeason);
    expect(buyCard("seal")).toBeUndefined();
    expect(card("seal")?.getAttribute("data-offer-buy")).toBe("gift:seal");
    expect(host.querySelector("[data-shop=code] input")).not.toBeNull();
  });

  const settledRealm = (realm_id: number) => ({
    model: "SettledRealm" as const,
    key: "0x5e7",
    value: { game_id: 1, realm_id, home: "7" },
  });

  it("tells the holder of a plain Realm what the Seal and the Welcome Pack raise its bonus to", () => {
    renderShop([settledRealm(42), homeOn(42, false)]);
    const raised = wordTable.shop.bonusRaised(wordTable.questBonusHolders.realm, 25, 50);
    expect(card("seal")?.textContent).toContain(raised);
    expect(card("Welcome")?.textContent).toContain(raised);
    expect(buyCard("seal")).toBeDefined();
  });

  const homeOn = (realm_id: number, has_wonder: boolean) => {
    const home = transferArmies().require("Structure", { game_id: 1, entity_id: 7 });
    const metadata = { ...home.metadata, realm_id, has_wonder };
    return { model: "Structure" as const, key: "0x7", value: wire({ ...home, metadata }) };
  };

  it("reads no bonus from a Realm attached to a home founded free", () => {
    for (const realm of [42, 538]) {
      renderShop([settledRealm(realm)]);
      expect(card("seal")?.textContent).not.toContain(
        wordTable.shop.bonusRaised(wordTable.questBonusHolders.realm, 25, 50),
      );
      expect(card("seal")?.textContent).not.toContain(wordTable.shop.bonusHeld(wordTable.questBonusHolders.wonder));
    }
  });

  it("tells the holder of a home settled on a Wonder that it pays the whole bonus already", () => {
    renderShop([settledRealm(538), homeOn(538, true)]);
    const held = wordTable.shop.bonusHeld(wordTable.questBonusHolders.wonder);
    expect(card("seal")?.textContent).toContain(held);
    expect(card("Welcome")?.textContent).toContain(held);
  });

  it("shows the Seal's +50% for the season whatever the player holds", () => {
    const welcomeDays = {
      model: "QuestBoost" as const,
      key: "0x5e8",
      value: { game_id: 1, account: PLAYER, expires_at: 99_999_999_999 },
    };
    const perk = wordTable.shop.benefit("+50%", wordTable.shop.questBonus(null));
    for (const held of [
      [],
      [welcomeDays],
      [settledRealm(42), homeOn(42, false)],
      [settledRealm(42), homeOn(42, false), welcomeDays],
      [settledRealm(538), homeOn(538, true)],
      [SEAL_ROW],
    ]) {
      renderShop(held);
      expect(card("seal")?.textContent).toContain(perk);
    }
  });

  it("tells a Seal holder on the Welcome Pack that the Seal gives its quest bonus already, and nobody without one", () => {
    renderShop([SEAL_ROW]);
    expect(card("Welcome")?.textContent).toContain(wordTable.shop.bonusHeld(sharedWords.ancientSeal));
    renderShop([]);
    expect(card("Welcome")?.textContent).not.toContain(wordTable.shop.bonusHeld(sharedWords.ancientSeal));
    expect(card("Welcome")?.textContent).not.toContain(
      wordTable.shop.bonusRaised(wordTable.questBonusHolders.realm, 25, 50),
    );
  });

  it("gives no such notice on a Welcome Pack the player owns, which only offers a gift", () => {
    view({ bonusNote: wordTable.shop.bonusHeld(sharedWords.ancientSeal), welcomeClaimed: true });
    expect(card("Welcome")?.textContent).not.toContain(wordTable.shop.bonusHeld(sharedWords.ancientSeal));
  });

  it("offers only fragment-spend actions whose command bit is enabled in SliceRules.command_mask while keeping cash-only packs", () => {
    renderShop([], ["BuySeal"]);
    expect(priceOf("seal")).toEqual([formatCharge(PASS_PRICE), formatDollars(SEAL_PRICE_CENTS)]);
    expect(sealTakesFragments()).toEqual({ me: true, gift: false });
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).not.toBeNull();
    expect(card("Welcome")).not.toBeNull();
    expect(host.querySelector('[data-shop-pack="Expedition"]')).not.toBeNull();

    renderShop([], ["BuyGiftSeal"]);
    expect(priceOf("seal")).toEqual([formatDollars(SEAL_PRICE_CENTS)]);
    expect(sealTakesFragments()).toEqual({ me: false, gift: true });

    renderShop([SEAL_ROW], ["BuyGiftSeal"]);
    expect(priceOf("gift:seal")).toEqual([
      wordTable.shop.giftShort,
      formatCharge(PASS_PRICE),
      formatDollars(SEAL_PRICE_CENTS),
    ]);
    expect(host.querySelector("[data-shop-items]")).toBeNull();

    renderShop([SEAL_ROW], ["BuyItem"]);
    expect(priceOf("gift:seal")).toEqual([wordTable.shop.giftShort, formatDollars(SEAL_PRICE_CENTS)]);

    renderShop([], ["BuyItem"]);
    expect(priceOf("seal")).toEqual([formatDollars(SEAL_PRICE_CENTS)]);
    expect(sealTakesFragments()).toEqual({ me: false, gift: false });
    expect(host.querySelector("[data-shop-items]")).not.toBeNull();
    expect(host.querySelector("[data-shop-packs]")).not.toBeNull();
    expect(card("Welcome")).not.toBeNull();
    expect(host.querySelector("[data-shop=code]")).not.toBeNull();
  });

  it("opens closed while the game sells no Fragments: it says so and still takes an Ancient Seal code", () => {
    renderShop([], false);
    const closed = host.querySelector("[data-shop=closed]");
    expect(closed?.textContent).toBe(
      "Fragments shop closedFragments purchases and spends are closed right now. You can still use an Ancient Seal code below.Have a code?Apply",
    );
    expect(host.querySelector(".ui-chip")).toBeNull();
    expect(closed?.querySelector("[data-shop=code]")).not.toBeNull();
    expect(card("seal")).toBeNull();
  });

  it("heads the shop, open or closed, with its title and close only, whatever Fragments the player holds", () => {
    const headHoldsTitleAndClose = () => {
      const head = document.querySelector(`[aria-label="${wordTable.shop.title}"] .ui-frame__head`)!;
      expect(head.querySelector(".ui-panel__name")?.textContent).toBe(wordTable.shop.title);
      expect(head.querySelector(".ui-chip")).toBeNull();
      expect([...head.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"))).toEqual([
        wordTable.close,
      ]);
    };
    const holding = [{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }];
    renderShop(holding, false);
    expect(host.querySelector("[data-shop=closed]")).not.toBeNull();
    headHoldsTitleAndClose();
    expect(host.querySelector("[data-offer-buy]")).toBeNull();
    renderShop(holding);
    expect(host.querySelector("[data-offer-buy]")).not.toBeNull();
    headHoldsTitleAndClose();
  });

  it("names no free bonus for a home with neither a Realm nor a ticket", () => {
    renderShop([]);
    expect(card("seal")?.textContent).not.toContain("already gives this bonus");
  });

  it.each(["play", "app-store"] as const)(
    "hides Get Fragments, cash-only packs, and direct web checkout inside the %s store shell while keeping in-game Seal spend, claimed Welcome status, and code redemption",
    (channel) => {
      appChannel.current = channel;
      view({ fragments: 1_250 });
      expect(priceOf("seal")).toEqual([formatCharge(PASS_PRICE)]);
      act(() => buyCard("seal")!.click());
      expect(confirmButton(wordTable.fragmentsPage.pay(SEAL_PRICE_CENTS))).toBeUndefined();
      cancelConfirm();
      expect(host.querySelector("[data-code]")).not.toBeNull();
      expect(host.querySelector("[data-shop-packs]")).toBeNull();
      expect(card("Welcome")).toBeNull();
      expect(host.querySelector('[data-offer-buy^="pack:"]')).toBeNull();
      expect(host.querySelector("[data-fragment-packs]")).toBeNull();
      expect(text()).not.toContain("$");

      view({ fragments: 1_250, welcomeClaimed: true });
      expect(card("Welcome")?.hasAttribute("data-owned")).toBe(true);
      expect(card("Welcome")?.tagName).not.toBe("BUTTON");
      expect(text()).not.toContain("$");
    },
  );

  it("maps 409 shop relay refusals cleanly on in-game gift code entry without raw codes or retry", async () => {
    const redeemSpy = vi
      .spyOn(identityClient, "redeemSealCode")
      .mockRejectedValueOnce(new IdentityRequestError(409, "seal_already_held"))
      .mockRejectedValueOnce(new IdentityRequestError(409, "game_ended"))
      .mockRejectedValueOnce(new IdentityRequestError(409, "game_not_found"))
      .mockRejectedValueOnce(new IdentityRequestError(409, "already_credited"));

    act(() =>
      root.render(
        <QueryClientProvider client={new QueryClient()}>
          <ShopCodeField />
        </QueryClientProvider>,
      ),
    );
    const input = host.querySelector<HTMLInputElement>("input")!;
    const submit = host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;

    for (const code of ["seal_already_held", "game_ended", "game_not_found", "already_credited"] as const) {
      act(() => {
        setter.call(input, "ABCD1234");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => submit.click());
      await vi.waitFor(() => expect(text()).toContain(wordTable.shop.refused[code]));
      expect(text()).not.toContain(code);
      expect(text()).not.toContain(wordTable.tryAgain);
      expect(host.querySelector('[data-shop="code"] button[type="button"]')).toBeNull();
    }
    expect(redeemSpy).toHaveBeenCalledTimes(4);
    expect(submit.textContent).toBe(wordTable.sealCode.redeem);
  });

  it("lists a gift Seal's code in the game it was bought in, once its purchase is minted", async () => {
    const minted = {
      eventId: "gift:0x1:1:1",
      chainId: "0x1",
      gameId: 1,
      purchaseId: "1",
      kind: "seal" as const,
      redeemed: false,
      redeemedAt: null,
      code: "GAME-2345",
    };
    const list = vi
      .spyOn(identityClient, "giftedSealCodes")
      .mockResolvedValueOnce({ gifts: [] })
      .mockResolvedValue({ gifts: [minted] });
    useIdentitySessionStore.setState({
      status: "signed-in",
      session: { user: { realmsId: "0xa1" } } as never,
      error: null,
    });
    renderShop([{ model: "GiftSealPurchase", key: "0x61f7", value: { game_id: 1, id: "1", buyer: PLAYER } }]);
    await vi.waitFor(() => expect(host.querySelector('[data-gifted-code="GAME-2345"]')).not.toBeNull());
    expect(list).toHaveBeenCalledTimes(2);
    useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
  });

  it("lets a Seal holder redeem a Welcome code in the in-game shop, and refuses a second Seal code there", async () => {
    vi.spyOn(identityClient, "redeemSealCode")
      .mockRejectedValueOnce(new IdentityRequestError(503, "seal_codes_unavailable"))
      .mockResolvedValueOnce({ held: true, granted: "welcome-pack" })
      .mockRejectedValueOnce(new IdentityRequestError(409, "seal_already_held"));
    renderShop([SEAL_ROW]);
    const apply = async (code: string) => {
      const input = host.querySelector<HTMLInputElement>("[data-shop=code] input")!;
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, code);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => host.querySelector<HTMLButtonElement>('[data-shop=code] button[type="submit"]')!.click());
    };
    const field = () => host.querySelector("[data-shop=code]")?.textContent;

    await apply("WELC2345");
    await vi.waitFor(() => expect(field()).toContain(wordTable.tryAgain));
    const tryAgain = [...host.querySelectorAll<HTMLButtonElement>("[data-shop=code] button")].find((button) =>
      button.textContent?.includes(wordTable.tryAgain),
    );
    await act(async () => tryAgain!.click());
    await vi.waitFor(() => expect(field()).toContain(wordTable.sealCode.welcomePackGranted));
    expect(host.querySelector<HTMLInputElement>("[data-shop=code] input")!.value).toBe("");
    await apply("SEAL2345");
    await vi.waitFor(() => expect(field()).toContain(wordTable.shop.refused.seal_already_held));
  });

  it("updates Oath Reroll, Stamina Refill, and Fill Relics bag counts immediately after spend from NativeFactStore", () => {
    const store = transferArmies();
    const itemFact = (kind: (typeof SHOP_ITEM_KINDS)[number], key: string, count: number) => ({
      model: "AccountItem",
      key,
      value: { game_id: 1, account: PLAYER, item_kind: kind, count },
    });
    store.applyFacts([
      itemFact("StaminaRefill", "0x17e0", 2),
      itemFact("OathReroll", "0x17e1", 1),
      itemFact("FillRelics", "0x17e2", 3),
      ...sellingFragments(store, true),
    ] as never);

    const BagProbe = () => (
      <div
        data-bag-probe={`${useAccountItemCount("StaminaRefill")},${useAccountItemCount("OathReroll")},${useAccountItemCount("FillRelics")}`}
      />
    );

    act(() =>
      root.render(
        <MemoryRouter initialEntries={["/g/0x1/1/map"]}>
          <QueryClientProvider client={new QueryClient()}>
            <GameProvider value={{ store, systemCalls: {} } as never} account={{ address: PLAYER } as never}>
              <Routes>
                <Route
                  path="/g/:chain/:game/:scene"
                  element={
                    <>
                      <BagProbe />
                      <ShopSheet
                        realm={store.require("Structure", { game_id: 1, entity_id: 7 })}
                        place="page"
                        onClose={() => {}}
                      />
                    </>
                  }
                />
              </Routes>
            </GameProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );

    expect(host.querySelector("[data-bag-probe]")?.getAttribute("data-bag-probe")).toBe("2,1,3");
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(wordTable.shop.heldCount(2));
    expect(host.querySelector('[data-shop-item="OathReroll"]')?.textContent).toContain(wordTable.shop.heldCount(1));
    expect(host.querySelector('[data-shop-item="FillRelics"]')?.textContent).toContain(wordTable.shop.heldCount(3));

    act(() =>
      store.applyFacts([
        itemFact("StaminaRefill", "0x17e0", 1),
        itemFact("OathReroll", "0x17e1", 0),
        itemFact("FillRelics", "0x17e2", 2),
      ] as never),
    );

    expect(host.querySelector("[data-bag-probe]")?.getAttribute("data-bag-probe")).toBe("1,0,2");
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(wordTable.shop.heldCount(1));
    expect(host.querySelector('[data-shop-item="OathReroll"] [data-held-count]')).toBeNull();
    expect(host.querySelector('[data-shop-item="FillRelics"]')?.textContent).toContain(wordTable.shop.heldCount(2));
  });

  it("states a refill's full bar once per army each game day on a game at the current release", () => {
    const store = renderShop([]);
    const refill = () => host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent ?? "";
    const pin = store.require("GameRelease", { game_id: 1 });
    const current = { ...pin, release_id: NATIVE_RELEASES.frontier.release };
    act(() =>
      store.applyFacts([{ model: "GameRelease", key: store.wireKeyOf("GameRelease", pin)!, value: current }] as never),
    );
    expect(refill()).toContain(wordTable.shop.items.StaminaRefill.detail);
  });

  it("is never opened on a game pinned at release 40, which refills 100%, then 50%, then 25%: this client refuses that game", () => {
    const SHARED_REFILLS_RELEASE = 40;
    const frontier = NATIVE_RELEASES.frontier.family;
    expect(() =>
      assertReleaseReadable(
        { game_id: 1, release_id: SHARED_REFILLS_RELEASE, created_release_id: SHARED_REFILLS_RELEASE },
        frontier,
        { [SHARED_REFILLS_RELEASE]: { schema: "schema", family: frontier, previous: 0 } },
        "schema",
        "http://shard.test",
      ),
    ).toThrow(GameOnOlderNumbersError);
  });
});

let renderRun = 0;

const renderShop = (
  facts: object[],
  selling: boolean | readonly FragmentSpendCommand[] = true,
  systemCalls: Record<string, unknown> = {},
) => {
  const store = transferArmies();
  store.applyFacts([labQuestRulesFact(), ...facts, ...sellingFragments(store, selling)] as never);
  renderRun += 1;
  act(() =>
    root.render(
      <MemoryRouter key={renderRun} initialEntries={["/g/0x1/1/map"]}>
        <QueryClientProvider client={new QueryClient()}>
          <GameProvider value={{ store, systemCalls } as never} account={{ address: PLAYER } as never}>
            <Routes>
              <Route
                path="/g/:chain/:game/:scene"
                element={
                  <ShopSheet
                    realm={store.require("Structure", { game_id: 1, entity_id: 7 })}
                    place="page"
                    onClose={() => {}}
                  />
                }
              />
              <Route path="/shop" element={<Opened />} />
            </Routes>
          </GameProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  return store;
};

const Opened = () => {
  const { pathname, search } = useLocation();
  return <i data-opened>{`${pathname}${search}`}</i>;
};
