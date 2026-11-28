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
import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "../value/fragments-fixture";
import { GameProvider } from "@/hooks/context/game-context";
import { SEASON_ONE_REALM_SKINS } from "@/shell/shop/season-one-skins";
import { SHOP_ITEM_KINDS, SHOP_PACK_IDS, WELCOME_PACK_HERO_URL } from "@/ui/design-system/domain-icon-meaning";
import { transferArmies } from "../army/transfer-fixture";
import { SHOP_ITEM_PRICE, SHOP_PACK_CONTENTS, SHOP_PACK_PRICE } from "../value/shop-items";
import { ShopSheet, ShopView, type ShopViewProps } from "./shop-sheet";
import { ANCIENT_SEAL } from "@bibliothecadao/types";
import { FRAGMENTS_PAGE_WORDS, INVITE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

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
const getPass = () =>
  [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Get the Ancient Seal"));

const view = (over: Partial<ShopViewProps>) => {
  const onBuy = vi.fn();
  const onBuyItem = vi.fn();
  const onBuyPack = vi.fn();
  const onBuyGiftSeal = vi.fn();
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
        buyingPack={null}
        gifting={false}
        gifts={[]}
        onBuyItem={onBuyItem}
        onBuyPack={onBuyPack}
        onBuyGiftSeal={onBuyGiftSeal}
        code={<i data-code />}
        onGetFragments={() => {}}
        onClose={() => {}}
        {...over}
      />,
    ),
  );
  return { onBuy, onBuyItem, onBuyPack, onBuyGiftSeal };
};

describe("the shop", () => {
  it("offers the Welcome Pack, Ancient Seal, Gift Pass, 3 items, and 3 repeatable value packs from nativeFragmentConstants", () => {
    view({ bag: { StaminaRefill: 2, OathReroll: 1, FillRelics: 0 } });
    expect(text()).toContain(ANCIENT_SEAL);
    expect(text()).toContain(SHOP_WORDS.founderBadge);
    expect(text()).toContain(SHOP_WORDS.passFor);
    expect(text()).toContain(SHOP_WORDS.questBonus(50));
    expect(getPass()?.disabled).toBe(true);
    expect(host.querySelector("[data-shop-short]")?.textContent).toBe(SHOP_WORDS.short(340, 660, 660));
    expect(host.querySelector("[data-code]")).not.toBeNull();
    expect(text()).toContain("Fragments 340");
    expect(text()).toContain(SHOP_WORDS.fragmentsLine(1));
    expect(host.querySelector("[data-shop-bag]")?.textContent).toContain(SHOP_WORDS.myBag);
    expect(host.querySelector("[data-shop-bag]")?.textContent).toContain(SHOP_WORDS.bagCount(2));
    expect(host.querySelector<HTMLImageElement>('[data-shop-pack="Welcome"] img')?.getAttribute("src")).toBe(
      WELCOME_PACK_HERO_URL,
    );
    expect([...host.querySelectorAll("[data-shop-item]")].map((el) => el.getAttribute("data-shop-item"))).toEqual([
      ...SHOP_ITEM_KINDS,
    ]);
    expect([...host.querySelectorAll("[data-shop-pack]")].map((el) => el.getAttribute("data-shop-pack"))).toEqual([
      ...SHOP_PACK_IDS,
    ]);
    expect(
      [...host.querySelectorAll("[data-season-one-skin]")].map((el) => el.getAttribute("data-season-one-skin")),
    ).toEqual(SEASON_ONE_REALM_SKINS.map((skin) => skin.id));
  });

  it("buys Welcome Pack, individual items, repeatable packs, and Gift Pass Code, and marks Welcome Pack once-only", () => {
    const { onBuyItem, onBuyPack, onBuyGiftSeal } = view({ fragments: 1_500 });
    act(() => host.querySelector<HTMLButtonElement>('[data-shop-pack="Welcome"] button')!.click());
    expect(onBuyPack).toHaveBeenCalledWith("Welcome");
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-item="FillRelics"]')!.click());
    expect(onBuyItem).toHaveBeenCalledWith("FillRelics");
    act(() => host.querySelector<HTMLButtonElement>('[data-buy-pack="Expedition"]')!.click());
    expect(onBuyPack).toHaveBeenCalledWith("Expedition");
    act(() => host.querySelector<HTMLButtonElement>("[data-buy-gift-seal]")!.click());
    expect(onBuyGiftSeal).toHaveBeenCalledOnce();
    expect(SHOP_ITEM_PRICE.StaminaRefill).toBe(nativeFragmentConstants.ITEM_PRICE_STAMINA_REFILL);
    expect(SHOP_PACK_PRICE.Refills10).toBe(nativeFragmentConstants.PACK_PRICE_REFILLS_10);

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

  it("disables Welcome Pack and all repeatable packs while any pack purchase is in flight", () => {
    view({ fragments: 1_500, buyingPack: "Expedition" });
    expect(host.querySelector<HTMLButtonElement>('[data-shop-pack="Welcome"] button')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('[data-buy-pack="Expedition"]')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>('[data-buy-pack="Refills10"]')?.disabled).toBe(true);
  });

  it("omits a quest boost percentage on the Welcome Pack while questBonus is unknown", () => {
    view({ questBonus: null });
    const welcome = host.querySelector('[data-shop-pack="Welcome"]')?.textContent ?? "";
    expect(welcome).toContain(
      SHOP_WORDS.welcomeSummary(SHOP_PACK_CONTENTS.Welcome.fragments, SHOP_PACK_CONTENTS.Welcome.boostDays, null),
    );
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

  it("sends the purchase from Get the Ancient Seal once the Fragments cover it", () => {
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

  it("opens Get Fragments for this game, coming back to the game's shop", () => {
    renderShop([]);
    const get = [...host.querySelectorAll("button")].find((button) => button.textContent === "Get Fragments")!;
    act(() => get.click());
    const opened = new URL(host.querySelector("[data-opened]")!.textContent!, "https://realms.test");
    expect(opened.pathname).toBe("/shop");
    expect(opened.searchParams.get("chain")).toBe("0x1");
    expect(opened.searchParams.get("game")).toBe("1");
    expect(opened.searchParams.get("next")).toBe("/g/0x1/1/map#shop");
  });

  it("offers only actions whose command bit is enabled in SliceRules.command_mask", () => {
    renderShop([], ["BuySeal"]);
    expect(getPass()).toBeDefined();
    expect(host.querySelector("[data-buy-gift-seal]")).toBeNull();
    expect(host.querySelector("[data-shop-items]")).toBeNull();
    expect(host.querySelector("[data-shop-packs]")).toBeNull();
    expect(host.querySelector('[data-shop-pack="Welcome"]')).toBeNull();

    renderShop([], ["BuyItem"]);
    expect(getPass()).toBeUndefined();
    expect(host.querySelector("[data-buy-gift-seal]")).toBeNull();
    expect(host.querySelector("[data-shop-items]")).not.toBeNull();
    expect(host.querySelector("[data-shop-packs]")).toBeNull();
    expect(host.querySelector('[data-shop-pack="Welcome"]')).toBeNull();
    expect(host.querySelector("[data-shop=code]")).not.toBeNull();
  });

  it("opens closed while the game sells no Fragments: it says so and still takes an Ancient Seal code", () => {
    renderShop([], false);
    const closed = host.querySelector("[data-shop=closed]");
    expect(closed?.textContent).toBe(
      "Fragments shop closedFragments purchases and spends are closed right now. You can still use an Ancient Seal code below.Have a code?Apply",
    );
    expect(closed?.querySelector("[data-shop=code]")).not.toBeNull();
    expect(host.querySelector("[data-shop=pass]")).toBeNull();
    expect([...host.querySelectorAll("button")].some((button) => button.textContent === "Get Fragments")).toBe(false);
  });

  it("names no free bonus for a home with neither a Realm nor a ticket", () => {
    renderShop([]);
    expect(host.querySelector("[data-shop=pass]")?.textContent).not.toContain("already gives this bonus");
  });

  it("stacks the Fragments row below its description inside narrow sheet containers and keeps rows non-shrinking", () => {
    const sheet = installHudSheet();
    try {
      view({ fragments: 1_250 });
      const body = host.querySelector<HTMLElement>(".ui-frame__body")!;
      expect(body).not.toBeNull();
      expect(window.getComputedStyle(body).containerType).toBe("inline-size");

      const rows = [...host.querySelectorAll<HTMLElement>(".ui-row")];
      expect(rows.length).toBeGreaterThanOrEqual(2);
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

      for (const otherRow of rows.filter((row) => row !== fragmentsRow)) {
        expect(matchesHasSelector(otherRow, rowWrapRule!.selectorText)).toBe(false);
      }
    } finally {
      sheet.remove();
    }
  });

  it.each(["play", "app-store"] as const)(
    "hides Get Fragments inside the %s store shell while keeping in-game Seal spend and code redemption",
    (channel) => {
      appChannel.current = channel;
      view({ fragments: 1_250 });
      expect(text()).toContain(SHOP_WORDS.founderBadge);
      expect(getPass()).toBeDefined();
      expect(host.querySelector("[data-code]")).not.toBeNull();
      expect(
        [...host.querySelectorAll("button")].some((button) => button.textContent === FRAGMENTS_PAGE_WORDS.title),
      ).toBe(false);
    },
  );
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

const renderShop = (facts: object[], selling: boolean | readonly FragmentSpendCommand[] = true) => {
  const store = transferArmies();
  const spendFacts =
    selling === false ? [] : selling === true ? sellingFragments(store) : sellingFragments(store, selling);
  store.applyFacts([...facts, ...spendFacts] as never);
  act(() =>
    root.render(
      <MemoryRouter initialEntries={["/g/0x1/1/map"]}>
        <QueryClientProvider client={new QueryClient()}>
          <GameProvider value={{ store, systemCalls: {} } as never} account={{ address: PLAYER } as never}>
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
