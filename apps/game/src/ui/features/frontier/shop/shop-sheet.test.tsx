import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const appChannel = vi.hoisted(() => ({ current: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", () => ({
  distributionChannel: () => appChannel.current,
  allowsWebCheckout: () => appChannel.current === "web",
}));

vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => {
    await sent;
    return "0x1";
  },
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { configManager, type FragmentSpendCommand } from "@bibliothecadao/eternum";
import {
  nativeFragmentConstants,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_CONTENTS,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { IdentityRequestError } from "@realms-world/identity";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { GameProvider } from "@/hooks/context/game-context";
import { SEAL_ART_URL, shopPackArt } from "@/ui/design-system/domain-icon-meaning";
import { toast } from "@/ui/features/event-feed/notify";
import { wire } from "@/testing/frontier/facts";
import { labQuestRulesFact } from "@/testing/frontier/quest-scenario";
import { transferArmies } from "../army/transfer-fixture";
import {
  BEST_VALUE_PACK,
  packRetailCents,
  packSavingsPercent,
  REPEATABLE_SHOP_PACKS,
  useAccountItemCount,
  purchaseItems,
} from "../value/shop-items";
import { useInGameShopCheckoutStore, DEFAULT_FRAGMENT_BUNDLE } from "@/shell/shop/in-game-checkout-store";
import { ShopCodeField, ShopSheet, ShopView, type ShopViewProps } from "./shop-sheet";
import { ANCIENT_SEAL, formatCharge, formatDollars, STORE_PRODUCTS } from "@bibliothecadao/types";
import {
  QUEST_BONUS_HOLDERS,
  FRAGMENTS_PAGE_WORDS,
  INVITE_WORDS,
  SEAL_CODE_WORDS,
  SHOP_WORDS,
  TRY_AGAIN,
} from "@/ui/design-system/kit/words";

const WELCOME_DAYS = SHOP_PACK_CONTENTS.Welcome.boostDays;

const PLAYER = "0x111";

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  appChannel.current = "web";
  vi.restoreAllMocks();
});

const text = () => host.textContent ?? "";
const getPass = () => host.querySelector<HTMLButtonElement>("[data-buy-seal-fragments]") ?? undefined;
const getDirectPass = () => host.querySelector<HTMLButtonElement>("[data-buy-seal-direct]") ?? undefined;
const card = (offer: "seal" | "Welcome") => host.querySelector(`[data-shop-offer="${offer}"]`);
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
        fragments={340}
        pass={{ held: false, buying: false, onBuy }}
        questBonus={50}
        bonusNote={null}
        bag={{ StaminaRefill: 0, OathReroll: 0, FillRelics: 0 }}
        welcomeClaimed={false}
        buyingItem={null}
        gifting={false}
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
  it("shows one scroll: the Welcome Pack and the Ancient Seal with their perks, supplies, every pack and every Fragment amount", () => {
    const { onGetFragments } = view({ bag: { StaminaRefill: 2, OathReroll: 1, FillRelics: 0 } });
    expect(host.querySelector("[data-shop-tabs]")).toBeNull();
    for (const perk of purchaseItems({ kind: "pack", packId: "Welcome" }, 50))
      expect(card("Welcome")?.textContent).toContain(perk.line);
    for (const perk of purchaseItems({ kind: "seal" }, 50)) expect(card("seal")?.textContent).toContain(perk.line);
    expect(card("Welcome")?.textContent).toContain(SHOP_WORDS.oncePerSeason);
    expect(card("seal")?.textContent).toContain(SHOP_WORDS.oncePerSeason);
    expect(card("seal")?.textContent).toContain(ANCIENT_SEAL);
    expect(text()).not.toContain("Founder");
    expect(card("Welcome")?.querySelector("img")?.getAttribute("src")).toBe(shopPackArt("Welcome"));
    expect(card("seal")?.querySelector("img")?.getAttribute("src")).toBe(SEAL_ART_URL);
    expect(card("Welcome")?.textContent).toContain(formatDollars(packRetailCents("Welcome")));
    expect(card("Welcome")?.textContent).toContain(SHOP_WORDS.saveBadge(packSavingsPercent("Welcome")!));
    expect(getPass()?.disabled).toBe(true);
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(340, 1_000, 1_000));
    expect(host.querySelector("[data-code]")).not.toBeNull();
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect([...host.querySelectorAll("[data-shop-item]")].map((el) => el.getAttribute("data-shop-item"))).toEqual([
      ...SHOP_ITEM_KINDS,
    ]);
    expect([...host.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack"))).toEqual([
      ...REPEATABLE_SHOP_PACKS,
    ]);
    for (const packId of REPEATABLE_SHOP_PACKS) {
      expect(host.querySelector(`[data-shop-pack="${packId}"] img`)?.getAttribute("src")).toBe(shopPackArt(packId));
    }
    expect(
      [...host.querySelectorAll("[data-fragment-bundle]")].map((el) => Number(el.getAttribute("data-fragment-bundle"))),
    ).toEqual(Object.values(STORE_PRODUCTS).map((product) => product.fragments));

    act(() => host.querySelector<HTMLButtonElement>("[data-shop-get-fragments]")!.click());
    expect(onGetFragments).toHaveBeenLastCalledWith(null);
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-fragments="1000"]')!.click());
    expect(onGetFragments).toHaveBeenLastCalledWith(1_000);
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
    expect(best[0]?.textContent).toContain(SHOP_WORDS.bestValue);
    for (const packId of REPEATABLE_SHOP_PACKS) {
      expect(packSavingsPercent(packId) ?? 0).toBeLessThanOrEqual(packSavingsPercent(BEST_VALUE_PACK) ?? 0);
    }
  });

  it("names every kind of item each pack holds, with its count, in the one list the cards and the checkout read", () => {
    for (const packId of SHOP_PACK_IDS) {
      const labels = purchaseItems({ kind: "pack", packId }, 50).map(({ label, figure }) => `${figure} ${label}`);
      for (const { kind, count } of SHOP_PACK_CONTENTS[packId].items) {
        expect(labels).toContain(`${SHOP_WORDS.bagCount(count)} ${SHOP_WORDS.items[kind].name}`);
      }
    }
    const welcome = purchaseItems({ kind: "pack", packId: "Welcome" }, 50).map(({ line }) => line);
    expect(welcome).toEqual([
      FRAGMENTS_PAGE_WORDS.pack(nativeFragmentConstants.WELCOME_PACK_FRAGMENTS),
      SHOP_WORDS.itemCount("StaminaRefill", nativeFragmentConstants.WELCOME_PACK_REFILLS),
      SHOP_WORDS.itemCount("OathReroll", nativeFragmentConstants.WELCOME_PACK_REROLLS),
      SHOP_WORDS.benefit("+50%", SHOP_WORDS.questBonus(WELCOME_DAYS)),
      SHOP_WORDS.benefit(
        `+${nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS}`,
        SHOP_WORDS.questFragments(WELCOME_DAYS),
      ),
    ]);
  });

  it("words the Seal's and the Welcome Pack's daily quest benefits by one template, the season or the pack's own days", () => {
    const lines = (purchase: Parameters<typeof purchaseItems>[0]) =>
      purchaseItems(purchase, 50).map(({ line }) => line);
    expect(lines({ kind: "seal" }).slice(0, 2)).toEqual([
      SHOP_WORDS.benefit("+50%", SHOP_WORDS.questBonus(null)),
      SHOP_WORDS.benefit(`+${nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS}`, SHOP_WORDS.questFragments(null)),
    ]);
    expect(lines({ kind: "pack", packId: "Welcome" }).slice(-2)).toEqual([
      SHOP_WORDS.benefit("+50%", SHOP_WORDS.questBonus(WELCOME_DAYS)),
      SHOP_WORDS.benefit(
        `+${nativeFragmentConstants.WELCOME_PACK_DAILY_QUEST_FRAGMENTS}`,
        SHOP_WORDS.questFragments(WELCOME_DAYS),
      ),
    ]);
    expect(WELCOME_DAYS * 86_400).toBe(nativeFragmentConstants.WELCOME_PACK_BOOST_SECONDS);
  });

  it("lists a pack's contents only when it holds more than one kind of item, so a ×10 pack says ×10 once", () => {
    view({});
    const expedition = host.querySelector('[data-shop-pack="Expedition"]')?.textContent ?? "";
    expect(expedition).toContain(SHOP_WORDS.bagCount(nativeFragmentConstants.EXPEDITION_PACK_REFILLS));
    for (const packId of ["Refills10", "Rerolls10", "FillRelics10"] as const) {
      const tile = host.querySelector(`[data-shop-pack="${packId}"]`)?.textContent ?? "";
      expect(tile.split(SHOP_WORDS.bagCount(10)).length - 1).toBe(1);
    }
  });

  it("offers cash-only packs with no global toggle, both cash and Fragments for the Ancient Seal, and Fragments-only singles", () => {
    const { onBuy, onBuyItem, onDirectCheckout } = view({ fragments: 0 });
    expect(host.querySelector("[data-shop-payment-toggle]")).toBeNull();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    const welcomeButton = host.querySelector<HTMLButtonElement>('[data-buy-pack="Welcome"]')!;
    expect(welcomeButton.disabled).toBe(false);
    expect(welcomeButton.textContent).toBe(formatDollars(SHOP_PACK_PRICE_CENTS.Welcome));
    act(() => welcomeButton.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Welcome" });

    expect(getPass()?.disabled).toBe(true);
    const directSeal = getDirectPass()!;
    expect(directSeal.disabled).toBe(false);
    expect(directSeal.textContent).toBe(formatDollars(SEAL_PRICE_CENTS));
    act(() => directSeal.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "seal" });

    for (const packId of REPEATABLE_SHOP_PACKS) {
      const button = host.querySelector<HTMLButtonElement>(`[data-buy-pack="${packId}"]`)!;
      expect(button.disabled).toBe(false);
      expect(button.textContent).toContain(formatDollars(SHOP_PACK_PRICE_CENTS[packId]));
      act(() => button.click());
      expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId });
    }

    for (const kind of SHOP_ITEM_KINDS) {
      const button = host.querySelector<HTMLButtonElement>(`[data-buy-item="${kind}"]`)!;
      expect(button.disabled).toBe(true);
      expect(button.textContent).not.toContain("$");
    }

    expect(onBuy).not.toHaveBeenCalled();
    expect(onBuyItem).not.toHaveBeenCalled();
  });

  it("opens in-game checkout drawer state with active game context for +Get, Direct Seal, and every Pack without leaving the game route", () => {
    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => host.querySelector<HTMLButtonElement>("[data-shop-get-fragments]")!.click());
    expect(host.querySelector("[data-opened]")).toBeNull();
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: { kind: "fragments", fragments: DEFAULT_FRAGMENT_BUNDLE },
    });

    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-fragments="1000"]')!.click());
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: { kind: "fragments", fragments: 1_000 },
    });

    useInGameShopCheckoutStore.getState().close();
    renderShop([]);
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-seal-direct]")!.click());
    expect(host.querySelector("[data-opened]")).toBeNull();
    expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
      game: { chainId: "0x1", gameId: 1 },
      selection: { kind: "direct", target: { kind: "seal" } },
    });

    for (const packId of SHOP_PACK_IDS) {
      useInGameShopCheckoutStore.getState().close();
      renderShop([]);
      act(() => host.querySelector<HTMLButtonElement>(`[data-buy-pack="${packId}"]`)!.click());
      expect(host.querySelector("[data-opened]")).toBeNull();
      expect(useInGameShopCheckoutStore.getState().request).toMatchObject({
        game: { chainId: "0x1", gameId: 1 },
        selection: { kind: "direct", target: { kind: "pack", packId } },
      });
    }
    useInGameShopCheckoutStore.getState().close();
  });

  it("executes real BuySeal, BuyGiftSeal, and BuyItem commands end-to-end inside ShopSheet and surfaces failures", async () => {
    const buy_seal = vi.fn().mockResolvedValue("0x1");
    const buy_gift_seal = vi.fn().mockResolvedValue("0x2");
    const buy_item = vi.fn().mockResolvedValue("0x3");
    const failed = vi.spyOn(toast, "failed").mockImplementation(() => "");

    renderShop([{ model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }], true, {
      buy_seal,
      buy_gift_seal,
      buy_item,
    });

    await act(async () => {
      getPass()!.click();
      await Promise.resolve();
    });
    expect(buy_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });

    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-buy-item="StaminaRefill"]')!.click();
      await Promise.resolve();
    });
    expect(buy_item).toHaveBeenCalledWith({
      signer: expect.objectContaining({ address: PLAYER }),
      itemKind: "StaminaRefill",
      quantity: 1,
    });

    const boom = new Error("rpc failed");
    buy_item.mockRejectedValueOnce(boom);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[data-buy-item="OathReroll"]')!.click();
      await Promise.resolve();
    });
    expect(failed).toHaveBeenCalledWith(boom, SHOP_WORDS.itemFailed);

    renderShop(
      [SEAL_ROW, { model: "Fragments", key: "0xf", value: { game_id: 1, account: PLAYER, balance: "1500" } }],
      true,
      { buy_gift_seal },
    );
    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click();
      await Promise.resolve();
    });
    expect(buy_gift_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });
  });

  it("buys individual items and a Gift Pass Code with Fragments, routes packs to direct checkout, and marks the Welcome Pack owned", () => {
    const { onBuyItem, onDirectCheckout, onBuyGiftSeal: giftBeforeHeld } = view({ fragments: 1_500 });
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-pack="Welcome"]')!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Welcome" });
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-item="FillRelics"]')!.click());
    expect(onBuyItem).toHaveBeenCalledWith("FillRelics");
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-pack="Expedition"]')!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Expedition" });
    expect(host.querySelector("[data-buy-gift-seal]")!.textContent).toContain(
      `${SHOP_WORDS.giftShort} · ${formatCharge(nativeFragmentConstants.SEAL_FRAGMENTS)}`,
    );
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click());
    expect(giftBeforeHeld).toHaveBeenCalledOnce();
    const held = view({ fragments: 1_500, pass: { held: true } });
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click());
    expect(held.onBuyGiftSeal).toHaveBeenCalledOnce();
    act(() => host.querySelector<HTMLButtonElement>("[data-gift-seal-direct]")!.click());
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
    expect(card("Welcome")?.textContent).toContain(SHOP_WORDS.owned);
    expect(card("Welcome")?.querySelector('[data-buy-pack="Welcome"]')).toBeNull();
    act(() => card("Welcome")!.querySelector<HTMLButtonElement>('[data-gift-pack="Welcome"]')!.click());
    expect(owned.onDirectCheckout).toHaveBeenLastCalledWith({ kind: "pack", packId: "Welcome", gift: true });
    expect(host.querySelector('[data-gifted-code="GIFTABCD"]')?.textContent).toContain(SHOP_WORDS.giftCodeReady);
    expect(host.querySelector('[data-gifted-code="GIFTDONE"]')?.textContent).toContain(SHOP_WORDS.giftCodeUsed);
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
    expect(copyButton().textContent).toBe(SHOP_WORDS.copyCode);
    expect(host.querySelector("[data-gifted-codes]")?.textContent).toContain(INVITE_WORDS.copyFailed);

    await act(async () => {
      copyButton().click();
      await Promise.resolve();
    });
    expect(copyButton().textContent).toBe(SHOP_WORDS.copied);
    expect(host.querySelector("[data-gifted-codes]")?.textContent).not.toContain(INVITE_WORDS.copyFailed);
  });

  it("still shows what the bag holds when buying items is switched off", () => {
    view({ onBuyItem: null, bag: { StaminaRefill: 2, OathReroll: 0, FillRelics: 0 } });
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect(host.querySelector("[data-buy-item]")).toBeNull();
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
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(990, 100, 100));
  });

  it("tells an account whose Realm pays a smaller quest bonus what the Seal raises it to, beside the Seal's offer", () => {
    view({ bonusNote: SHOP_WORDS.bonusRaised(QUEST_BONUS_HOLDERS.realm, 25, 50) });
    expect(card("seal")?.textContent).toContain(SHOP_WORDS.bonusRaised(QUEST_BONUS_HOLDERS.realm, 25, 50));
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(340, 1_000, 1_000));
    expect(getPass()).toBeDefined();
  });

  it("sends the purchase from Get Seal once the Fragments cover it", () => {
    const { onBuy } = view({ fragments: 1_200 });
    expect(host.querySelector("[data-shop-short]")).toBeNull();
    act(() => getPass()!.click());
    expect(onBuy).toHaveBeenCalledOnce();
  });

  it("offers no purchase, and still the code field, while it is not known whether the account holds the Ancient Seal", () => {
    view({ pass: null });
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-code]")).not.toBeNull();
  });

  it("reads a held Ancient Seal from the account's Seal row: owned, no purchase, and still a field for a Welcome code", () => {
    renderShop([SEAL_ROW]);
    expect(card("seal")?.hasAttribute("data-owned")).toBe(true);
    expect(card("seal")?.textContent).toContain(SHOP_WORDS.owned);
    expect(card("seal")?.textContent).not.toContain(SHOP_WORDS.oncePerSeason);
    expect(getPass()).toBeUndefined();
    expect(getDirectPass()).toBeUndefined();
    expect(host.querySelector("[data-shop=code] input")).not.toBeNull();
  });

  const settledRealm = (realm_id: number) => ({
    model: "SettledRealm" as const,
    key: "0x5e7",
    value: { game_id: 1, realm_id, home: "7" },
  });

  it("tells the holder of a plain Realm what the Seal and the Welcome Pack raise its bonus to", () => {
    renderShop([settledRealm(42), homeOn(42, false)]);
    const raised = SHOP_WORDS.bonusRaised(QUEST_BONUS_HOLDERS.realm, 25, 50);
    expect(card("seal")?.textContent).toContain(raised);
    expect(card("Welcome")?.textContent).toContain(raised);
    expect(getPass()).toBeDefined();
  });

  const homeOn = (realm_id: number, has_wonder: boolean) => {
    const home = transferArmies().require("Structure", { game_id: 1, entity_id: 7 });
    const metadata = { ...home.metadata, realm_id, has_wonder };
    return { model: "Structure" as const, key: "0x7", value: wire({ ...home, metadata }) };
  };

  it("reads no bonus from a Realm attached to a home founded free", () => {
    for (const realm of [42, 538]) {
      renderShop([settledRealm(realm)]);
      expect(card("seal")?.textContent).not.toContain(SHOP_WORDS.bonusRaised(QUEST_BONUS_HOLDERS.realm, 25, 50));
      expect(card("seal")?.textContent).not.toContain(SHOP_WORDS.bonusHeld(QUEST_BONUS_HOLDERS.wonder));
    }
  });

  it("tells the holder of a home settled on a Wonder that it pays the whole bonus already", () => {
    renderShop([settledRealm(538), homeOn(538, true)]);
    const held = SHOP_WORDS.bonusHeld(QUEST_BONUS_HOLDERS.wonder);
    expect(card("seal")?.textContent).toContain(held);
    expect(card("Welcome")?.textContent).toContain(held);
  });

  it("shows the Seal's +50% for the season whatever the player holds", () => {
    const welcomeDays = {
      model: "QuestBoost" as const,
      key: "0x5e8",
      value: { game_id: 1, account: PLAYER, expires_at: 99_999_999_999 },
    };
    const perk = SHOP_WORDS.benefit("+50%", SHOP_WORDS.questBonus(null));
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
    expect(card("Welcome")?.textContent).toContain(SHOP_WORDS.bonusHeld(ANCIENT_SEAL));
    renderShop([]);
    expect(card("Welcome")?.textContent).not.toContain(SHOP_WORDS.bonusHeld(ANCIENT_SEAL));
    expect(card("Welcome")?.textContent).not.toContain(SHOP_WORDS.bonusRaised(QUEST_BONUS_HOLDERS.realm, 25, 50));
  });

  it("gives no such notice on a Welcome Pack the player owns, which only offers a gift", () => {
    view({ bonusNote: SHOP_WORDS.bonusHeld(ANCIENT_SEAL), welcomeClaimed: true });
    expect(card("Welcome")?.textContent).not.toContain(SHOP_WORDS.bonusHeld(ANCIENT_SEAL));
  });

  it("offers only fragment-spend actions whose command bit is enabled in SliceRules.command_mask while keeping cash-only packs", () => {
    renderShop([], ["BuySeal"]);
    expect(getPass()).toBeDefined();
    expect(getDirectPass()).toBeDefined();
    expect(host.querySelector("[data-buy-gift-seal]")).toBeNull();
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).not.toBeNull();
    expect(card("Welcome")).not.toBeNull();
    expect(host.querySelector('[data-shop-pack="Expedition"]')).not.toBeNull();

    renderShop([], ["BuyGiftSeal"]);
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-buy-gift-seal]")).not.toBeNull();
    expect(host.querySelector("[data-shop-items]")).toBeNull();

    renderShop([], ["BuyItem"]);
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-buy-gift-seal]")).toBeNull();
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
    expect(host.querySelector("[data-shop-get-fragments]")).toBeNull();
  });

  it("shows held Fragments in the closed shop when the player holds a positive balance, without unlocking any spend or purchase action", () => {
    renderShop([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }], false);
    expect(host.querySelector("[data-shop=closed]")).not.toBeNull();
    const chip = host.querySelector(".ui-chip");
    expect(chip?.textContent).toBe("15");
    expect(chip?.getAttribute("aria-label")).toContain(SHOP_WORDS.fragments(15));
    expect(host.querySelector("[data-shop=code]")).not.toBeNull();
    expect(card("seal")).toBeNull();
    expect(host.querySelector("[data-shop-get-fragments]")).toBeNull();
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).toBeNull();

    renderShop([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "0" } }], false);
    expect(host.querySelector("[data-shop=closed]")).not.toBeNull();
    expect(host.querySelector(".ui-chip")).toBeNull();
  });

  it("names no free bonus for a home with neither a Realm nor a ticket", () => {
    renderShop([]);
    expect(card("seal")?.textContent).not.toContain("already gives this bonus");
  });

  it.each(["play", "app-store"] as const)(
    "hides +Get, Get Fragments, cash-only packs, and direct web checkout inside the %s store shell while keeping in-game Seal spend, claimed Welcome status, and code redemption",
    (channel) => {
      appChannel.current = channel;
      view({ fragments: 1_250 });
      expect(getPass()).toBeDefined();
      expect(getDirectPass()).toBeUndefined();
      expect(host.querySelector("[data-shop-get-fragments]")).toBeNull();
      expect(host.querySelector("[data-code]")).not.toBeNull();
      expect(host.querySelector("[data-shop-packs]")).toBeNull();
      expect(card("Welcome")).toBeNull();
      expect(host.querySelector("[data-buy-pack]")).toBeNull();
      expect(host.querySelector("[data-fragment-packs]")).toBeNull();
      expect(text()).not.toContain("$");

      view({ fragments: 1_250, welcomeClaimed: true });
      expect(card("Welcome")?.hasAttribute("data-owned")).toBe(true);
      expect(card("Welcome")?.querySelector("button")).toBeNull();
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
      await vi.waitFor(() => expect(text()).toContain(SHOP_WORDS.refused[code]));
      expect(text()).not.toContain(code);
      expect(text()).not.toContain(TRY_AGAIN);
      expect(host.querySelector('[data-shop="code"] button[type="button"]')).toBeNull();
    }
    expect(redeemSpy).toHaveBeenCalledTimes(4);
    expect(submit.textContent).toBe(SEAL_CODE_WORDS.redeem);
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
    await vi.waitFor(() => expect(host.querySelector('[data-gifted-code="GAME-2345"]')).not.toBeNull(), {
      timeout: 4_500,
    });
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
    await vi.waitFor(() => expect(field()).toContain(TRY_AGAIN));
    const tryAgain = [...host.querySelectorAll<HTMLButtonElement>("[data-shop=code] button")].find((button) =>
      button.textContent?.includes(TRY_AGAIN),
    );
    await act(async () => tryAgain!.click());
    await vi.waitFor(() => expect(field()).toContain(SEAL_CODE_WORDS.welcomePackGranted));
    expect(host.querySelector<HTMLInputElement>("[data-shop=code] input")!.value).toBe("");
    await apply("SEAL2345");
    await vi.waitFor(() => expect(field()).toContain(SHOP_WORDS.refused.seal_already_held));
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
                      <ShopSheet realm={store.require("Structure", { game_id: 1, entity_id: 7 })} onClose={() => {}} />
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
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect(host.querySelector('[data-shop-item="OathReroll"]')?.textContent).toContain(SHOP_WORDS.bagCount(1));
    expect(host.querySelector('[data-shop-item="FillRelics"]')?.textContent).toContain(SHOP_WORDS.bagCount(3));

    act(() =>
      store.applyFacts([
        itemFact("StaminaRefill", "0x17e0", 1),
        itemFact("OathReroll", "0x17e1", 0),
        itemFact("FillRelics", "0x17e2", 2),
      ] as never),
    );

    expect(host.querySelector("[data-bag-probe]")?.getAttribute("data-bag-probe")).toBe("1,0,2");
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(1));
    expect(host.querySelector('[data-shop-item="OathReroll"]')?.textContent).not.toContain(SHOP_WORDS.bagCount(1));
    expect(host.querySelector('[data-shop-item="FillRelics"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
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
                  <ShopSheet realm={store.require("Structure", { game_id: 1, entity_id: 7 })} onClose={() => {}} />
                }
              />
              <Route path="/shop" element={<Opened />} />
            </Routes>
          </GameProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
};

const Opened = () => {
  const { pathname, search } = useLocation();
  return <i data-opened>{`${pathname}${search}`}</i>;
};
