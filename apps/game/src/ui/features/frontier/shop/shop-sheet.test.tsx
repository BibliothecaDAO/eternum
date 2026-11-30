import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installHudSheet } from "@/ui/design-system/kit/hud-sheet-test-support";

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
  SEAL_EARN_BACK_DAYS,
  SEAL_PRICE_CENTS,
  SHOP_ITEM_KINDS,
  SHOP_ITEM_PRICE,
  SHOP_PACK_IDS,
  SHOP_PACK_PRICE_CENTS,
} from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "../../../../testing/frontier/fragments-fixture";
import { IdentityRequestError } from "@realms-world/identity";
import { identityClient } from "@/hooks/context/identity-session";
import { GameProvider } from "@/hooks/context/game-context";
import { SEASON_ONE_REALM_SKINS } from "@/shell/shop/season-one-skins";
import { shopPackMeaning, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { toast } from "@/ui/features/event-feed/notify";
import { transferArmies } from "../army/transfer-fixture";
import { REPEATABLE_SHOP_PACKS, useAccountItemCount, welcomePackSummary } from "../value/shop-items";
import { ShopCodeField, ShopSheet, ShopView, type ShopViewProps } from "./shop-sheet";
import { ANCIENT_SEAL, formatDollars } from "@bibliothecadao/types";
import {
  FRAGMENTS_PAGE_WORDS,
  INVITE_WORDS,
  SEAL_CODE_WORDS,
  SHOP_WORDS,
  TRY_AGAIN,
} from "@/ui/design-system/kit/words";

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
const selectTab = (tab: "featured" | "supplies" | "packs" | "seal") =>
  act(() => host.querySelector<HTMLButtonElement>(`[data-shop-tabs] [data-tab="${tab}"]`)!.click());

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
        bonusHeld={null}
        bag={{ StaminaRefill: 0, OathReroll: 0, FillRelics: 0 }}
        welcomeClaimed={false}
        boostSecondsLeft={0}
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
  it("renders the Tactile Vault Featured view and filters cleanly across Featured, Supplies, Packs, and Seal tabs", () => {
    const { onGetFragments } = view({ bag: { StaminaRefill: 2, OathReroll: 1, FillRelics: 0 } });
    expect([...host.querySelectorAll("[data-shop-tabs] [data-tab]")].map((el) => el.getAttribute("data-tab"))).toEqual(
      Object.keys(SHOP_WORDS.tabs),
    );
    expect(text()).toContain(ANCIENT_SEAL);
    expect(text()).toContain(SHOP_WORDS.founderBadge);
    expect(text()).toContain(SHOP_WORDS.questBonus(50));
    expect(text()).toContain(SHOP_WORDS.sealDailyDrip(nativeFragmentConstants.SEAL_DAILY_QUEST_FRAGMENTS));
    expect(text()).toContain(SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS));
    expect(text()).toContain(welcomePackSummary(50));
    expect(getPass()?.disabled).toBe(true);
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(340, 1_000, 1_000));
    expect(host.querySelector("[data-code]")).not.toBeNull();
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect(host.querySelector<HTMLImageElement>('[data-shop-pack="Welcome"] img')?.getAttribute("src")).toBe(
      WELCOME_PACK_HERO_URL,
    );
    expect(shopPackMeaning("FillRelics10")).toBe("pack-fill-relics-10");
    expect(host.querySelector<HTMLImageElement>('[data-shop-pack="FillRelics10"] img')?.getAttribute("src")).toContain(
      "pack-fill-relics-10",
    );
    expect(SEAL_PRICE_CENTS).toBe(999);
    expect(SHOP_PACK_PRICE_CENTS.Expedition).toBe(nativeFragmentConstants.PACK_PRICE_EXPEDITION);
    expect(SHOP_PACK_PRICE_CENTS.Expedition).toBe(299);
    expect(welcomePackSummary(50)).toContain(`${nativeFragmentConstants.WELCOME_PACK_FRAGMENTS}`);
    expect(SHOP_PACK_PRICE_CENTS.FillRelics10).toBe(nativeFragmentConstants.PACK_PRICE_FILL_RELICS_10);
    expect([...host.querySelectorAll("[data-shop-item]")].map((el) => el.getAttribute("data-shop-item"))).toEqual([
      ...SHOP_ITEM_KINDS,
    ]);
    expect(
      [...host.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack")).sort(),
    ).toEqual([...SHOP_PACK_IDS].sort());
    expect(
      [...host.querySelectorAll("[data-season-one-skin]")].map((el) => el.getAttribute("data-season-one-skin")),
    ).toEqual(SEASON_ONE_REALM_SKINS.map((skin) => skin.id));

    act(() => host.querySelector<HTMLButtonElement>("[data-shop-get-fragments]")!.click());
    expect(onGetFragments).toHaveBeenCalledOnce();

    selectTab("supplies");
    expect(host.querySelector("[data-shop-bag]")?.textContent).toContain(SHOP_WORDS.myBag);
    expect(host.querySelector("[data-shop-bag]")?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect(host.querySelector("[data-shop-items]")?.textContent).toContain(SHOP_WORDS.fragmentsOnly);
    expect(text()).toContain(SHOP_WORDS.fragments(340));
    expect(text()).toContain(SHOP_WORDS.fragmentsLine(1));
    expect(host.querySelector("[data-shop=pass]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).toBeNull();

    selectTab("packs");
    expect(host.querySelector("[data-shop-packs]")?.textContent).toContain(SHOP_WORDS.cashOnly);
    expect([...host.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack"))).toEqual([
      ...SHOP_PACK_IDS,
    ]);
    expect(host.querySelector("[data-shop-items]")).toBeNull();

    selectTab("seal");
    expect(text()).toContain(SHOP_WORDS.passFor);
    expect(text()).not.toContain(SHOP_WORDS.directCheckoutNote);
    expect(SHOP_WORDS.sealPaysNext(SEAL_EARN_BACK_DAYS).length).toBeLessThanOrEqual(40);
    expect(host.querySelector("[data-code]")).not.toBeNull();
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).toBeNull();
  });

  it("offers cash-only packs with no global toggle, both cash and Fragments for the Ancient Seal, and Fragments-only singles", () => {
    const { onBuy, onBuyItem, onDirectCheckout } = view({ fragments: 0 });
    expect(host.querySelector("[data-shop-payment-toggle]")).toBeNull();
    expect(host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(host.querySelector("[data-shop-packs]")?.textContent).toContain(SHOP_WORDS.cashOnly);

    const welcomeButton = host.querySelector<HTMLButtonElement>('[data-buy-pack="Welcome"]')!;
    expect(welcomeButton.disabled).toBe(false);
    expect(welcomeButton.textContent).toBe(formatDollars(SHOP_PACK_PRICE_CENTS.Welcome));
    expect(host.querySelector('[data-shop-pack="Welcome"]')?.textContent).toContain(welcomePackSummary(50));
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

    selectTab("packs");
    const fullWelcomeButton = host.querySelector<HTMLButtonElement>('[data-buy-pack="Welcome"]')!;
    expect(fullWelcomeButton.textContent).toBe(formatDollars(SHOP_PACK_PRICE_CENTS.Welcome));
    for (const packId of REPEATABLE_SHOP_PACKS) {
      const button = host.querySelector<HTMLButtonElement>(`[data-buy-pack="${packId}"]`)!;
      expect(button.textContent).toBe(formatDollars(SHOP_PACK_PRICE_CENTS[packId]));
    }

    expect(onBuy).not.toHaveBeenCalled();
    expect(onBuyItem).not.toHaveBeenCalled();
  });

  it("opens direct checkout URLs with active game context for +Get, Direct Seal, and every Pack inside ShopSheet", () => {
    renderShop([]);
    act(() => host.querySelector<HTMLButtonElement>("[data-shop-get-fragments]")!.click());
    const getUrl = new URL(host.querySelector("[data-opened]")!.textContent!, "https://realms.test");
    expect(getUrl.pathname).toBe("/shop");
    expect(getUrl.searchParams.get("chain")).toBe("0x1");
    expect(getUrl.searchParams.get("game")).toBe("1");
    expect(getUrl.searchParams.get("target")).toBeNull();
    expect(getUrl.searchParams.get("next")).toBe("/g/0x1/1/map#shop");

    renderShop([]);
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-seal-direct]")!.click());
    const sealUrl = new URL(host.querySelector("[data-opened]")!.textContent!, "https://realms.test");
    expect(sealUrl.pathname).toBe("/shop");
    expect(sealUrl.searchParams.get("target")).toBe("seal");
    expect(sealUrl.searchParams.get("next")).toBe("/g/0x1/1/map#shop");

    for (const packId of SHOP_PACK_IDS) {
      renderShop([]);
      act(() => host.querySelector<HTMLButtonElement>(`[data-buy-pack="${packId}"]`)!.click());
      const opened = new URL(host.querySelector("[data-opened]")!.textContent!, "https://realms.test");
      expect(opened.pathname).toBe("/shop");
      expect(opened.searchParams.get("chain")).toBe("0x1");
      expect(opened.searchParams.get("game")).toBe("1");
      expect(opened.searchParams.get("target")).toBe("pack");
      expect(opened.searchParams.get("pack")).toBe(packId);
      expect(opened.searchParams.get("next")).toBe("/g/0x1/1/map#shop");
    }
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
      host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click();
      await Promise.resolve();
    });
    expect(buy_gift_seal).toHaveBeenCalledWith({ signer: expect.objectContaining({ address: PLAYER }) });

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
  });

  it("buys individual items and Gift Pass Code with Fragments, routes packs to direct checkout, and marks Welcome Pack once-only", () => {
    const { onBuyItem, onDirectCheckout, onBuyGiftSeal } = view({ fragments: 1_500 });
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-pack="Welcome"]')!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Welcome" });
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-item="FillRelics"]')!.click());
    expect(onBuyItem).toHaveBeenCalledWith("FillRelics");
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-pack="Expedition"]')!.click());
    expect(onDirectCheckout).toHaveBeenCalledWith({ kind: "pack", packId: "Expedition" });
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click());
    expect(onBuyGiftSeal).toHaveBeenCalledOnce();
    expect(SHOP_ITEM_PRICE.StaminaRefill).toBe(nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL);
    expect(SHOP_PACK_PRICE_CENTS.Refills10).toBe(nativeFragmentConstants.PACK_PRICE_REFILLS_10);

    view({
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
    expect(host.querySelector('[data-shop-pack="Welcome"]')?.hasAttribute("data-claimed")).toBe(true);
    expect(host.querySelector('[data-shop-pack="Welcome"] button')).toBeNull();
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

  it("omits a quest boost percentage on the Welcome Pack while questBonus is unknown", () => {
    view({ questBonus: null });
    const welcome = host.querySelector('[data-shop-pack="Welcome"]')?.textContent ?? "";
    expect(welcome).toContain(welcomePackSummary(null));
    expect(welcome).not.toContain("+50%");
  });

  it("prices a gap below the smallest purchase at that purchase", () => {
    view({ fragments: 990 });
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(990, 100, 100));
  });

  it("tells an account whose Realm already pays the quest bonus that it does, beside the Seal's offer", () => {
    view({ bonusHeld: "Realm" });
    expect(host.querySelector("[data-shop=pass]")?.textContent).toContain(SHOP_WORDS.bonusHeld("Realm"));
    expect(getPass()).toBeDefined();
  });

  it("sends the purchase from Get Seal once the Fragments cover it", () => {
    const { onBuy } = view({ fragments: 1_200 });
    expect(host.querySelector("[data-shop-short]")).toBeNull();
    act(() => getPass()!.click());
    expect(onBuy).toHaveBeenCalledOnce();
  });

  it("offers no purchase or code while it is not known whether the account holds the Ancient Seal", () => {
    view({ pass: null });
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-code]")).toBeNull();
  });

  it("reads a held Ancient Seal from the account's Seal row: no purchase, no code, the Ancient Seal named as held", () => {
    renderShop([{ model: "Seal", key: "0x5ea1", value: { game_id: 1, account: PLAYER, granted_at: "1" } }]);
    expect(text()).toContain(SHOP_WORDS.held);
    expect(text()).toContain(SHOP_WORDS.founderBadge);
    expect(host.querySelector("[data-shop=pass]")?.hasAttribute("data-held")).toBe(true);
    expect(host.querySelectorAll("[data-season-one-skin]")).toHaveLength(SEASON_ONE_REALM_SKINS.length);
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-shop=code]")).toBeNull();
  });

  it("tells the holder of a Realm settled as this home that its Realm pays the quest bonus already", () => {
    renderShop([{ model: "SettledRealm", key: "0x5e7", value: { game_id: 1, realm_id: 42, home: "7" } }]);
    expect(host.querySelector("[data-shop=pass]")?.textContent).toContain(SHOP_WORDS.bonusHeld("Realm"));
    expect(getPass()).toBeDefined();
  });

  it("opens Get Fragments for this game from Supplies tab, coming back to the game's shop", () => {
    renderShop([]);
    selectTab("supplies");
    const get = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === FRAGMENTS_PAGE_WORDS.title,
    )!;
    act(() => get.click());
    const opened = new URL(host.querySelector("[data-opened]")!.textContent!, "https://realms.test");
    expect(opened.pathname).toBe("/shop");
    expect(opened.searchParams.get("chain")).toBe("0x1");
    expect(opened.searchParams.get("game")).toBe("1");
    expect(opened.searchParams.get("next")).toBe("/g/0x1/1/map#shop");
  });

  it("offers only fragment-spend actions whose command bit is enabled in SliceRules.command_mask while keeping cash-only packs", () => {
    renderShop([], ["BuySeal"]);
    expect(getPass()).toBeDefined();
    expect(getDirectPass()).toBeDefined();
    expect(host.querySelector("[data-buy-gift-seal]")).toBeNull();
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector('[data-shop-tabs] [data-tab="supplies"]')).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).not.toBeNull();
    expect(host.querySelector('[data-shop-pack="Welcome"]')).not.toBeNull();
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
    expect(host.querySelector('[data-shop-pack="Welcome"]')).not.toBeNull();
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
    expect(host.querySelector("[data-shop=pass]")).toBeNull();
    expect(host.querySelector("[data-shop-get-fragments]")).toBeNull();
  });

  it("shows held Fragments in the closed shop when the player holds a positive balance, without unlocking any spend or purchase action", () => {
    renderShop([{ model: "Fragments", key: "0x1", value: { game_id: 1, account: PLAYER, balance: "15" } }], false);
    expect(host.querySelector("[data-shop=closed]")).not.toBeNull();
    const chip = host.querySelector(".ui-chip");
    expect(chip?.textContent).toBe("15");
    expect(chip?.getAttribute("aria-label")).toContain(SHOP_WORDS.fragments(15));
    expect(host.querySelector("[data-shop=code]")).not.toBeNull();
    expect(host.querySelector("[data-shop=pass]")).toBeNull();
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
    expect(host.querySelector("[data-shop=pass]")?.textContent).not.toContain("already gives this bonus");
  });

  it("stacks the Fragments row below its description inside narrow sheet containers and keeps rows non-shrinking", () => {
    const sheet = installHudSheet();
    try {
      view({ fragments: 1_250 });
      selectTab("supplies");
      const body = host.querySelector<HTMLElement>(".ui-frame__body")!;
      expect(body).not.toBeNull();
      expect(window.getComputedStyle(body).containerType).toBe("inline-size");

      const rows = [...host.querySelectorAll<HTMLElement>(".ui-row")];
      expect(rows.length).toBeGreaterThanOrEqual(1);
      for (const row of rows) {
        expect(window.getComputedStyle(row).flexShrink).toBe("0");
      }
      const fragmentsRow = rows.find((row) => row.textContent?.includes(SHOP_WORDS.fragments(1_250)))!;
      expect(fragmentsRow).toBeDefined();
      expect(body.contains(fragmentsRow)).toBe(true);
      expect(fragmentsRow.querySelector(".ui-row__controls > .ui-button:not([data-icon-only])")?.textContent).toBe(
        FRAGMENTS_PAGE_WORDS.title,
      );

      const narrowRules = narrowContainerRules(sheet, 390);
      const rowWrapRule = narrowRules.find((rule) => matchesHasSelector(fragmentsRow, rule.selectorText));
      expect(rowWrapRule?.style.flexWrap).toBe("wrap");

      const controlsRule = narrowRules.find(
        (rule) =>
          rule.selectorText.endsWith("> .ui-row__controls") &&
          matchesHasSelector(fragmentsRow, rule.selectorText.slice(0, -"> .ui-row__controls".length)),
      );
      expect(controlsRule?.style.flexBasis).toBe("100%");

      const controlChildRule = narrowRules.find(
        (rule) =>
          rule.selectorText.endsWith("> .ui-row__controls > *") &&
          matchesHasSelector(fragmentsRow, rule.selectorText.slice(0, -"> .ui-row__controls > *".length)),
      );
      expect(controlChildRule?.style.flexGrow).toBe("1");
    } finally {
      sheet.remove();
    }
  });

  it.each(["play", "app-store"] as const)(
    "hides +Get, Get Fragments, cash-only packs, and direct web checkout inside the %s store shell while keeping in-game Seal spend, claimed Welcome status, and code redemption",
    (channel) => {
      appChannel.current = channel;
      view({ fragments: 1_250 });
      expect(text()).toContain(SHOP_WORDS.founderBadge);
      expect(getPass()).toBeDefined();
      expect(getDirectPass()).toBeUndefined();
      expect(host.querySelector("[data-shop-get-fragments]")).toBeNull();
      expect(host.querySelector("[data-code]")).not.toBeNull();
      expect(host.querySelector("[data-shop-packs]")).toBeNull();
      expect(host.querySelector('[data-shop-pack="Welcome"]')).toBeNull();
      expect(host.querySelector("[data-buy-pack]")).toBeNull();
      expect(host.querySelector('[data-shop-tabs] [data-tab="packs"]')).toBeNull();
      expect(text()).not.toContain(SHOP_WORDS.directCheckoutNote);
      expect(text()).not.toContain("$");

      view({ fragments: 1_250, welcomeClaimed: true, boostSecondsLeft: 3_600 });
      expect(host.querySelector('[data-shop-pack="Welcome"]')?.hasAttribute("data-claimed")).toBe(true);
      expect(host.querySelector('[data-shop-pack="Welcome"] button')).toBeNull();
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

    selectTab("supplies");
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
    expect(host.querySelector("[data-shop-bag]")?.textContent).toContain(SHOP_WORDS.bagCount(0));
    expect(host.querySelector('[data-shop-item="StaminaRefill"]')?.textContent).toContain(SHOP_WORDS.bagCount(1));
    expect(host.querySelector('[data-shop-item="OathReroll"]')?.textContent).not.toContain(SHOP_WORDS.bagCount(1));
    expect(host.querySelector('[data-shop-item="FillRelics"]')?.textContent).toContain(SHOP_WORDS.bagCount(2));
  });
});

type ContainerRule = CSSGroupingRule & { conditionText: string; containerQuery: string };

const isContainerRule = (rule: CSSRule): rule is ContainerRule => "containerQuery" in rule && "cssRules" in rule;

const narrowContainerRules = (sheet: HTMLStyleElement, maxWidthPx: number): CSSStyleRule[] =>
  [...sheet.sheet!.cssRules]
    .filter(
      (rule): rule is ContainerRule => isContainerRule(rule) && rule.conditionText === `(max-width: ${maxWidthPx}px)`,
    )
    .flatMap((container) =>
      [...container.cssRules].filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule),
    );

const matchesHasSelector = (element: Element, selector: string): boolean => {
  const predicates: string[] = [];
  let base = "";
  for (let i = 0; i < selector.length; i++) {
    if (selector.startsWith(":has(", i)) {
      let depth = 0;
      const start = i + 5;
      for (i = start; i < selector.length; i++) {
        if (selector[i] === "(") depth++;
        else if (selector[i] === ")") {
          if (depth === 0) break;
          depth--;
        }
      }
      predicates.push(selector.slice(start, i).trim());
    } else {
      base += selector[i];
    }
  }
  const trimmedBase = base.trim();
  if (!trimmedBase || !element.matches(trimmedBase)) return false;
  return predicates.every((inner) => element.querySelector(`:scope ${inner}`) !== null);
};

let renderRun = 0;

const renderShop = (
  facts: object[],
  selling: boolean | readonly FragmentSpendCommand[] = true,
  systemCalls: Record<string, unknown> = {},
) => {
  const store = transferArmies();
  store.applyFacts([...facts, ...sellingFragments(store, selling)] as never);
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
