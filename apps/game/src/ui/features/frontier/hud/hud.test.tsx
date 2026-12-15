import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useConnectionStore } from "@/hooks/store/use-connection-store";
import { realmWait } from "@/ui/design-system/kit/reasons";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { dayOf } from "@bibliothecadao/eternum";
import { sharedWords, CATCH_UP_LEVEL, formatShort, rankName, RealmLevels, TroopType } from "@bibliothecadao/types";

import { OpeningProvider } from "../opening/opening-context";
import { EARLY_REALM, MID_REALM } from "../research/progression-fixture";
import { canResearchNow, readResearchTree } from "../research/research-tree";
import { ArmyCard, OpenSlotCard } from "./army-row";
import { ArmyToken, OpenSlot } from "./army-token";
import { useChatKey } from "./chat-key";
import { dayClock, dayBounds, endedDay, seasonDay } from "./day-clock";
import { armyName } from "./dock-armies";
import { useOnePanel } from "./one-panel";
import { MenuPage } from "./menu-page";
import { OrderBar } from "./order-bar";
import { PickedArmy } from "./picked-army";
import { DayMedallion, DayPill } from "./day-pill";
import { RealmCard } from "./realm-card";
import { TopBarView } from "./phone-top-bar";
import { phoneMenuProps, PhoneTabBar } from "./frontier-nav";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";
import { NativeFactStore, SHOP_ITEM_KINDS } from "@bibliothecadao/eternum/game-client";
import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import { readRealmBag } from "../value/shop-items";
import { OfflineBanner, OfflineNotice } from "./offline-notice";
import { type StoreReading, storeLine, storeRateText } from "./status-strip";

const text = (markup: string) => new DOMParser().parseFromString(markup, "text/html").body.textContent ?? "";

let host: HTMLDivElement;
let root: Root;
/** The buttons drawn, by the name a player or a screen reader meets them by. */
const barButtons = () =>
  [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent);

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the day clock", () => {
  const rules = {
    dayUnitSeconds: 4 * 3_600,
    seed: 1n,
    startMainAt: 0,
    scheduledEndAt: 21 * 20 * 14_400,
    endAt: 21 * 20 * 14_400,
  };

  it("counts days from one on the season's calendar, ends today with its day and says how long tomorrow lasts", () => {
    const eleventh = dayOf(rules, 0)!;
    let today = eleventh;
    for (let index = 0; index < 11; index += 1) today = dayOf(rules, today.end)!;
    const now = today.start + 3_600;
    const clock = dayClock(rules, now);
    const tomorrow = dayOf(rules, today.end)!;
    expect(clock.day).toBe(12);
    expect(clock.endsAt).toBe(today.end);
    expect(clock.secondsLeft).toBe(today.end - now);
    expect(clock.tomorrowSeconds).toBe(tomorrow.end - tomorrow.start);
    expect(clock.shareLeft).toBeCloseTo((today.end - now) / (today.end - today.start));
    expect(clock.tone).toBe("calm");
  });

  it("turns ember in the last hour, and knows nothing before the season starts", () => {
    expect(dayClock(rules, dayOf(rules, 0)!.end - 600).tone).toBe("ember");
    const before = dayClock({ ...rules, startMainAt: 10 * 16 * 3_600 }, 3_600);
    expect(before.day).toBeUndefined();
    expect(before.endsAt).toBeUndefined();
  });
});

describe("the status strip", () => {
  it("says a store in one line: what it holds of its limit, its rate and when it is full", () => {
    const wheat: StoreReading = { kind: "wheat", amount: 1_771, limit: 6_000, tone: "calm", flyTarget: "wheat" };
    expect(storeLine({ ...wheat, perHour: 302, fullIn: 14 * 3_600 })).toBe(
      "Wheat 1,771 of 6,000 · +5/min · Full in 14h",
    );
    expect(storeLine({ ...wheat, amount: 4_800, tone: "amber", perHour: 302, fullIn: 1_800 })).toBe(
      "Wheat 4,800 of 6,000 (80%) · +5/min · Full in 30m",
    );
    expect(storeLine({ ...wheat, amount: 5_975, tone: "amber", perHour: 302, fullIn: 300 })).toBe(
      "Wheat 5,975 of 6,000 (99%) · +5/min · Full in 5m",
    );
    expect(storeLine({ ...wheat, amount: 6_000, perHour: 302, fullIn: 0 })).toBe("Wheat 6,000 of 6,000 · Full");
    // No building makes it: no rate to say, and no moment it fills.
    expect(storeLine(wheat)).toBe("Wheat 1,771 of 6,000");
    // Essence has no limit.
    expect(storeLine({ ...wheat, kind: "essence", amount: 18_250, limit: undefined })).toBe("Essence 18,250");
    expect(storeLine({ ...wheat, amount: undefined })).toBe("Wheat — of 6,000");
  });

  const store = (kind: StoreReading["kind"], amount: number | undefined, limit?: number): StoreReading => ({
    kind,
    amount,
    limit,
    tone: "calm",
    flyTarget: `test-${kind}`,
  });

  it("reads a 24-hour day in hours on the day pill, as Play does: never '1d' (live-qa-night-1 P3-8)", () => {
    const day = dayClock(
      {
        dayUnitSeconds: 4 * 3_600,
        seed: 1n,
        startMainAt: 0,
        scheduledEndAt: 21 * 20 * 14_400,
        endAt: 21 * 20 * 14_400,
      },
      3_600,
    );
    const clock = { ...day, secondsLeft: 24 * 3_600, tomorrowSeconds: 24 * 3_600 };
    const markup = renderToStaticMarkup(<DayPill clock={clock} />);
    expect(markup).toContain(`aria-label="Day ${day.day}`);
    expect(text(markup)).toContain("24h");
    expect(markup).not.toMatch(/\b1d\b/);
  });

  it("turns the day pill red in its last hour", () => {
    const day = dayClock(
      {
        dayUnitSeconds: 4 * 3_600,
        seed: 1n,
        startMainAt: 0,
        scheduledEndAt: 21 * 20 * 14_400,
        endAt: 21 * 20 * 14_400,
      },
      3_600,
    );
    const morning = renderToStaticMarkup(<DayPill clock={{ ...day, shareLeft: 0.75, tone: "calm" }} />);
    expect(text(morning)).not.toContain("Day ends");
    expect(text(morning)).not.toContain(wordTable.tomorrowLasts(0).words);
    expect(morning).toContain("text-hud-ink");
    expect(morning).not.toContain("text-hud-bad");
    expect(morning).toContain('data-fill-share="25"');
    const lastHour = renderToStaticMarkup(
      <DayPill clock={{ ...day, secondsLeft: 600, shareLeft: 0.05, tone: "ember" }} />,
    );
    expect(lastHour).toContain(`aria-label="Day ${day.day}`);
    expect(text(lastHour)).toContain("10m");
    expect(lastHour).toContain("text-hud-bad");
    expect(lastHour).toContain('data-fill-share="95"');
    expect(lastHour).toContain('data-tone="ember"');
  });

  it("lays a phone's and a tablet's one bar: the place switch, Essence, Labor and Wheat opening the realm, the day; the lesson and the quest under it", () => {
    const day = dayClock(
      {
        dayUnitSeconds: 4 * 3_600,
        seed: 1n,
        startMainAt: 0,
        scheduledEndAt: 21 * 20 * 14_400,
        endAt: 21 * 20 * 14_400,
      },
      3_600,
    );
    const onOpenRealm = vi.fn();
    const onOpenMenu = vi.fn();
    const onShop = vi.fn();
    act(() =>
      root.render(
        <TopBarView
          clock={<DayMedallion clock={day} />}
          fragments={{ held: 1_250, open: false, onShop }}
          menu={{ open: false, dot: "2 unread feed events", onOpen: onOpenMenu }}
          stocks={{
            realmName: "Duskbite",
            onOpenRealm,
            stores: [
              store("essence", 125_000),
              { ...store("labor", 9_000, 18_000), perHour: 180 },
              store("wheat", 3_000, 6_000),
              store("troops", 1_500, 3_000),
            ],
          }}
          notice={<aside aria-label="Lesson" />}
          quest={<button type="button">Quest</button>}
        />,
      ),
    );
    const bar = host.querySelector(".frontier-bar")!;
    expect(
      [...bar.children].map(
        (part) => part.getAttribute("aria-label") || part.querySelector("[aria-label]")?.getAttribute("aria-label"),
      ),
    ).toEqual(["Duskbite", wordTable.shop.fragments(1_250), wordTable.todayWord, "Menu"]);
    const sun = bar.querySelector<HTMLElement>("[data-medallion]")!;
    expect(sun.textContent).toBe(wordTable.dayLeftCompact(day.secondsLeft));
    expect(sun.querySelector("[data-fill-share]")?.getAttribute("data-fill-share")).toBe(
      String(Math.round((1 - day.shareLeft!) * 100)),
    );
    const fragments = bar.querySelector<HTMLButtonElement>('button[data-store="fragments"]')!;
    expect(fragments.textContent).toBe(formatShort(1_250));
    act(() => fragments.click());
    expect(onShop).toHaveBeenCalledTimes(1);
    const menu = bar.querySelector<HTMLButtonElement>(':scope > button[aria-label="Menu"]')!;
    expect(menu.hasAttribute("data-hud-menu")).toBe(true);
    expect(menu.classList.contains("ui-popover")).toBe(false);
    expect(menu.querySelector('[data-icon="menu"]')).not.toBeNull();
    expect(menu.querySelector("[data-dot]")).not.toBeNull();
    act(() => menu.click());
    expect(onOpenMenu).toHaveBeenCalledTimes(1);
    const realm = bar.querySelector<HTMLButtonElement>('button[aria-label="Duskbite"]')!;
    expect([...realm.querySelectorAll(".frontier-stock-chip")].map((chip) => chip.getAttribute("data-store"))).toEqual([
      "essence",
      "labor",
      "wheat",
    ]);
    act(() => realm.click());
    expect(onOpenRealm).toHaveBeenCalledTimes(1);
    expect(host.querySelector('.frontier-phone-float__lead > aside[aria-label="Lesson"]')).not.toBeNull();
    expect(host.querySelector(".frontier-phone-float__quest")?.textContent).toBe("Quest");
  });

  it("marks a realm below the catch-up level Catch-up, naming the rank whose castle Labor, quest rewards and storage it gets", () => {
    for (const level of [RealmLevels.Settlement, RealmLevels.City, RealmLevels.Kingdom, RealmLevels.Empire]) {
      act(() =>
        root.render(<RealmCard name="Duskbite" kind="realm" level={level} fragments={0} lords={null} stores={[]} />),
      );
      const mark = host.querySelector("[data-catch-up]");
      if (level < CATCH_UP_LEVEL) {
        expect(mark?.textContent).toBe(wordTable.realmCard.catchUp);
        expect(mark?.getAttribute("aria-label")).toBe(wordTable.realmCard.catchUpLine(rankName(CATCH_UP_LEVEL)));
      } else {
        expect(mark).toBeNull();
      }
    }
  });

  it("shows the realm card's stores in order with rates, exact accessible labels and the Fragments tile", () => {
    const onShop = vi.fn();
    act(() =>
      root.render(
        <RealmCard
          name="Duskbite"
          kind="realm"
          level={1}
          fragments={250}
          lords={null}
          onShop={onShop}
          stores={[
            store("essence", 125_000),
            store("labor", 18_000, 18_000),
            { ...store("wheat", undefined, 6_000), perHour: 300 },
            store("troops", 420, 1_500),
          ]}
        />,
      ),
    );
    const plates = [...host.querySelectorAll('[data-store] [role="img"]')];
    expect(plates.map((plate) => plate.closest("[data-store]")!.getAttribute("data-store"))).toEqual([
      "essence",
      "labor",
      "wheat",
      "lords",
      "troops",
    ]);
    expect(plates.map((plate) => plate.getAttribute("aria-label"))).toEqual([
      "Essence 125,000",
      "Labor 18,000 of 18,000",
      "Wheat — of 6,000 · +5/min",
      "LORDS",
      "Knights 420 of 1,500",
    ]);
    expect(host.querySelector('[data-store="wheat"] .frontier-realm-card__caption')?.textContent).toBe("+5/min");
    expect(host.querySelector('[data-store="labor"] .frontier-realm-card__caption')?.textContent).toBe("Labor");
    const fragments = host.querySelector<HTMLButtonElement>('[data-store="fragments"] button');
    expect(fragments?.getAttribute("aria-label")).toBe("Fragments 250");
    act(() => fragments!.click());
    expect(onShop).toHaveBeenCalledTimes(1);
  });

  it("lays the player's bag under the troops as the troops lie: each item's icon and count, the Seal when held, no labels, and a tap opens the Shop", () => {
    const onShop = vi.fn();
    const store = new NativeFactStore();
    const account = 0x111n;
    store.applyFacts([
      { model: "AccountItem", key: "0x17e0", value: { game_id: 1, account, item_kind: "StaminaRefill", count: 2 } },
      { model: "AccountItem", key: "0x17e1", value: { game_id: 1, account, item_kind: "OathReroll", count: 3 } },
      { model: "Seal", key: "0x5ea1", value: { game_id: 1, account, granted_at: "1" } },
      { model: "CurrentSeason", key: "0x5ea2", value: { family: GAME_FAMILIES.blitz, season_game_id: 1 } },
    ] as never);
    const bag = readRealmBag(store, 1, account);
    act(() =>
      root.render(
        <RealmCard
          name="Duskbite"
          kind="realm"
          level={1}
          fragments={0}
          lords={null}
          bag={bag}
          onShop={onShop}
          stores={[]}
        />,
      ),
    );
    const cells = [...host.querySelectorAll("[data-realm-bag] > li")];
    expect(cells.map((cell) => cell.getAttribute("data-bag-item") ?? "seal")).toEqual([...SHOP_ITEM_KINDS, "seal"]);
    expect(cells.map((cell) => cell.querySelector("[aria-label]")?.getAttribute("aria-label"))).toEqual([
      wordTable.shop.itemCount("StaminaRefill", 2),
      wordTable.shop.itemCount("OathReroll", 3),
      wordTable.shop.itemCount("FillRelics", 0),
      wordTable.shop.itemCount("Sword", 0),
      wordTable.shop.itemCount("Shield", 0),
      wordTable.shop.sealHolder,
    ]);
    expect(host.querySelectorAll("[data-realm-bag] .frontier-realm-card__caption")).toHaveLength(0);
    act(() => cells[1]!.querySelector("button")!.click());
    expect(onShop).toHaveBeenCalledTimes(1);

    act(() =>
      root.render(
        <RealmCard
          name="Duskbite"
          kind="realm"
          level={1}
          fragments={0}
          lords={null}
          bag={readRealmBag(new NativeFactStore(), 1, account)}
          stores={[]}
        />,
      ),
    );
    expect(host.querySelector("[data-bag-seal]")).toBeNull();
    const outsideTheSeason = [...host.querySelectorAll("[data-realm-bag] > li")].map((cell) =>
      cell.getAttribute("data-bag-item"),
    );
    expect(outsideTheSeason).toEqual(["StaminaRefill", "OathReroll", "FillRelics"]);
    const seasons = (family: number, season_game_id: number) => {
      const seasonStore = new NativeFactStore();
      seasonStore.applyFacts([{ model: "CurrentSeason", key: "0x5ea3", value: { family, season_game_id } }] as never);
      return readRealmBag(seasonStore, 1, account).items.map((item) => item.kind);
    };
    expect(seasons(GAME_FAMILIES.blitz, 2)).toEqual(outsideTheSeason);
    expect(seasons(GAME_FAMILIES.frontier, 1)).toEqual(outsideTheSeason);
    act(() => root.render(<RealmCard name="Duskbite" kind="realm" level={1} fragments={0} lords={null} stores={[]} />));
    expect(host.querySelector("[data-realm-bag]")).toBeNull();
  });

  it("formats store rates through one helper", () => {
    expect(storeRateText({ ...store("labor", 100, 1_000), perHour: 180 })).toBe("+3/min");
    expect(storeRateText({ ...store("troops", 100, 1_000), perHour: 100 })).toBe("+1.7/min");
    expect(storeRateText({ ...store("labor", 1_000, 1_000), perHour: 180, fullIn: 0 })).toBeNull();
    expect(storeRateText({ ...store("labor", 100, 1_000), perHour: 0 })).toBeNull();
  });
});

describe("the army token", () => {
  // Frontier's explore costs 20 stamina (config/source/frontier/base.ts).
  const token = (stamina: { current: number; max: number }) =>
    renderToStaticMarkup(
      <ArmyToken
        label="Army 1"
        art={undefined}
        stamina={{ ...stamina, perExplore: 20 }}
        troops={5_000}
        selected={false}
      />,
    );
  /** The bar's segments as drawn: each one's length (its flex-grow) and fill. */
  const staminaFills = (markup: string) =>
    [...markup.matchAll(/role="meter"[^>]*><i[^>]*width:([\d.]+)%/g)].map(([, fill]) => Number(fill));

  it("wears no XP number, its stamina one unbroken bar, and its troops", () => {
    const markup = token({ current: 60, max: 120 });
    // The owner, 13 November 2026: no XP number on the army; its way to the next point is a ring.
    expect(text(markup)).toBe("5,000");
    expect(markup).toContain('role="group"');
    expect(staminaFills(markup)).toEqual([50]);
    expect(staminaFills(token({ current: 90, max: 150 }))).toEqual([60]);
  });

  it("reads an army on a desktop's card: its title and its stamina exact", () => {
    const onPick = vi.fn();
    act(() =>
      root.render(
        <ArmyCard
          label="Army 2"
          number={2}
          art={undefined}
          stamina={{ current: 90, max: 150, perExplore: 20 }}
          selected
          onPick={onPick}
        />,
      ),
    );
    expect(host.textContent).toContain("Army 2");
    expect(host.textContent).toContain("90/150");
    const meter = host.querySelector('[role="meter"]')!;
    expect([meter.getAttribute("aria-valuenow"), meter.getAttribute("aria-valuemax")]).toEqual(["90", "150"]);
    const card = host.querySelector<HTMLButtonElement>('button[aria-label="Army 2"]')!;
    expect(card.getAttribute("aria-pressed")).toBe("true");
    act(() => card.click());
    expect(onPick).toHaveBeenCalled();
  });

  it("is picked with a tap, and an open slot opens Deploy", () => {
    const onPick = vi.fn();
    const onDeploy = vi.fn();
    act(() =>
      root.render(
        <>
          <ArmyToken label="Army 1" art={undefined} stamina={undefined} troops={undefined} selected onPick={onPick} />
          <OpenSlot label="Deploy" pulse onDeploy={onDeploy} />
        </>,
      ),
    );
    const [token, slot] = host.querySelectorAll("button");
    expect(token.textContent).toBe("—");
    expect(token.getAttribute("aria-pressed")).toBe("true");
    act(() => token.click());
    act(() => slot.click());
    expect(onPick).toHaveBeenCalled();
    expect(onDeploy).toHaveBeenCalled();
  });
});

describe("an open slot whose army is being deployed", () => {
  it("says Deploying… on its Deploy and cannot be pressed until the deploy's outcome", () => {
    const onDeploy = vi.fn();
    act(() => root.render(<OpenSlotCard number={2} filling="Deploying…" onDeploy={onDeploy} />));
    const deploy = host.querySelector("button")!;
    expect(host.textContent).toContain("Slot 2 · Open");
    expect(deploy.getAttribute("aria-label")).toBe("Deploy");
    expect(deploy.dataset.kind).toBe("secondary");
    expect(deploy.getAttribute("aria-busy")).toBe("true");
    expect(deploy.textContent).toBe("Deploying…");
    act(() => deploy.click());
    expect(onDeploy).not.toHaveBeenCalled();
  });
});

describe("the phone tab bar", () => {
  it("lays Realm, Surface, Research, Season and Chat in one 5-tab bar without Menu, each with its count", () => {
    const onSurface = vi.fn();
    const placeTabs = (
      <>
        <button type="button" aria-label="Realm">
          Realm
        </button>
        <button type="button" aria-label="Map view, Surface">
          Surface
        </button>
      </>
    );
    act(() =>
      root.render(
        <PhoneTabBar
          surface={null}
          onSurface={onSurface}
          researchReady
          feedUnread={2}
          chatUnread={3}
          placeTabs={placeTabs}
        />,
      ),
    );
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Realm",
      "Map view, Surface",
      "Research",
      "Season",
      "Chat",
    ]);
    expect(buttons.map((button) => button.getAttribute("aria-current"))).toEqual([null, null, null, null, null]);
    expect(buttons.map((button) => button.querySelector(".frontier-tab__badge")?.textContent ?? null)).toEqual([
      null,
      null,
      "1",
      null,
      "3",
    ]);
    act(() => buttons[3]!.click());
    expect(onSurface).toHaveBeenLastCalledWith("season");
    act(() =>
      root.render(
        <PhoneTabBar
          surface="season"
          onSurface={onSurface}
          researchReady={false}
          feedUnread={0}
          chatUnread={0}
          placeTabs={placeTabs}
        />,
      ),
    );
    expect(barButtons()).toEqual(["Realm", "Map view, Surface", "Research", "Season", "Chat"]);
    expect(host.querySelector('button[aria-label="Season"]')!.getAttribute("aria-current")).toBe("page");
    expect(host.querySelector('button[aria-label="Menu"]')).toBeNull();
    const menuState = phoneMenuProps({ surface: "settings", onSurface, feedUnread: 2, form: "phone" });
    expect(phoneMenuProps({ surface: "today", onSurface, feedUnread: 0, form: "phone" }).open).toBe(false);
    expect(phoneMenuProps({ surface: "shop", onSurface, feedUnread: 0, form: "phone" }).open).toBe(false);
    expect([menuState.open, menuState.dot]).toEqual([true, wordTable.unreadFeedEvents(2)]);
    expect(phoneMenuProps({ surface: null, onSurface, feedUnread: 0, form: "phone" }).dot).toBeUndefined();
    act(() => root.render(<TopBarView clock={<span>Day</span>} stocks={{ stores: [] }} menu={menuState} />));
    const menuButton = host.querySelector<HTMLButtonElement>('[data-hud-menu][aria-label="Menu"]')!;
    expect(menuButton.getAttribute("aria-current")).toBe("page");
    expect(menuButton.getAttribute("aria-expanded")).toBe("true");
    expect(menuButton.querySelector('[data-icon="menu"]')).not.toBeNull();
    expect(menuButton.querySelector("[data-dot]")?.getAttribute("aria-label")).toBe(wordTable.unreadFeedEvents(2));
    act(() => menuButton.click());
    expect(onSurface).toHaveBeenLastCalledWith("menu");
  });

  it("keeps Season and Chat on the tab bar from the first minute while Research waits on its moment", () => {
    act(() =>
      root.render(
        <OpeningProvider opened={new Set()}>
          <PhoneTabBar surface={null} onSurface={vi.fn()} researchReady={false} feedUnread={0} chatUnread={0} />
        </OpeningProvider>,
      ),
    );
    expect(barButtons()).toEqual(["Season", "Chat"]);
  });

  it("names an army by its troops, and the picked army by that name alone, with no chip for the count", () => {
    expect(armyName(TroopType.Paladin, 6_938)).toBe(`6,938 ${sharedWords.frontierTroopNames[TroopType.Paladin].other}`);
    expect(armyName(TroopType.Archer, 1)).toBe(`1 ${sharedWords.frontierTroopNames[TroopType.Archer].one}`);
    act(() =>
      root.render(
        <PickedArmy
          army={{
            explorerId: 7,
            label: armyName(TroopType.Paladin, 400),
            number: 1,
            art: "paladin-t1",
            stamina: { current: 100, max: 100, perExplore: 10 },
            secondsToFull: 0,
            ethereal: undefined,
          }}
          refill={null}
          onDetails={() => undefined}
        />,
      ),
    );
    expect(host.querySelector(".army-tray__name")?.textContent).toBe("400 Scouts");
    expect(host.querySelector(".ui-chip")).toBeNull();
  });

  it("dots Research only while a node can be researched now", () => {
    expect(canResearchNow(readResearchTree(EARLY_REALM))).toBe(false);
    expect(canResearchNow(readResearchTree(MID_REALM))).toBe(true);
    expect(canResearchNow(undefined)).toBe(false);
  });
});

describe("the Menu", () => {
  it("holds what the tab bar does not: the Feed with its unread count, Today, Shop, Settings and the Guide, then Exit, What's new left to Settings", () => {
    const handlers = {
      onFeed: vi.fn(),
      onShop: vi.fn(),
      onToday: vi.fn(),
      onSettings: vi.fn(),
      onExit: vi.fn(),
      onClose: vi.fn(),
    };
    act(() => root.render(<MenuPage events={2} guide="https://docs.realms.party/frontier/" {...handlers} />));
    const words = [...document.querySelectorAll("section[aria-label='Menu'] nav .menu-tile")].map(
      (tile) => tile.textContent,
    );
    expect(words).toEqual(["Feed2", "Today", "Shop", "Settings", "Guide", "Exit"]);
    const button = (word: string) =>
      [...document.querySelectorAll<HTMLButtonElement>("section[aria-label='Menu'] button")].find((candidate) =>
        candidate.textContent?.startsWith(word),
      )!;
    for (const [word, handler] of [
      ["Feed", handlers.onFeed],
      ["Shop", handlers.onShop],
      ["Today", handlers.onToday],
      ["Settings", handlers.onSettings],
      ["Exit", handlers.onExit],
    ] as const) {
      act(() => button(word).click());
      expect(handler).toHaveBeenCalled();
    }
    expect(button("Resume")).toBeUndefined();
    act(() =>
      document.querySelector<HTMLButtonElement>("section[aria-label='Menu'] button[aria-label='Close']")!.click(),
    );
    expect(handlers.onClose).toHaveBeenCalled();
  });
});

describe("the HUD's surfaces", () => {
  it("lets go of the tapped plot when a surface opens, so one sheet stands at a time", () => {
    const Host = () => {
      const { openSurface } = useOnePanel(null);
      return (
        <button type="button" onClick={() => openSurface("research")}>
          Research
        </button>
      );
    };
    useUIStore.getState().setSelectedBuildingHex({ structureId: 7, innerCol: 10, innerRow: 10 });
    act(() => root.render(<Host />));
    act(() => host.querySelector("button")!.click());
    expect(useUIStore.getState().selectedBuildingHex).toBeNull();
  });
});

describe("the order bar", () => {
  const covered = { cost: 30, held: 90, wait: undefined };

  // Owner, 27 October 2026: "Yes double tapping to explore on mobile, the confirm bar can be compacted into one single
  // row". The second tap on the tile sends the order (worldmap-order-preview.test.tsx); the bar is its preview.
  it("shows in one row what an order leaves, its verb to send it and × to drop it", () => {
    const onCancel = vi.fn();
    const onGo = vi.fn();
    act(() =>
      root.render(
        <OrderBar
          kind="explore"
          stamina={covered}
          wheat={{ cost: 100, held: 4_410, wait: undefined }}
          onCancel={onCancel}
          onGo={onGo}
        />,
      ),
    );
    expect(host.children).toHaveLength(1);
    // Named for assistive technology (and the playtest's phone step) by its order; its icons say it on screen.
    expect(host.querySelector('section[aria-label="Explore"]')).not.toBeNull();
    expect([...host.querySelectorAll('[role="img"]')].map((chip) => chip.getAttribute("aria-label"))).toEqual([
      "stamina 90 → 60",
      "Wheat −100",
    ]);
    expect(host.textContent).toBe("90 → 60−100Explore");
    expect(barButtons()).toEqual(["Explore", "Cancel"]);
    act(() => host.querySelector<HTMLButtonElement>('button[data-kind="primary"]')!.click());
    expect(onGo).toHaveBeenCalledTimes(1);
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Cancel"]')!.click());
    expect(onCancel).toHaveBeenCalled();
  });

  it("stands the refill in the row when the order's stamina is short", () => {
    act(() =>
      root.render(
        <OrderBar
          kind="explore"
          stamina={{ cost: 30, held: 13, wait: 111 }}
          wheat={{ cost: 100, held: 4_410, wait: undefined }}
          refill={<button type="button">Refill</button>}
          onCancel={() => {}}
          onGo={() => {}}
        />,
      ),
    );
    expect(host.children).toHaveLength(1);
    expect(host.querySelector('section[aria-label="Explore"] [data-tone="bad"]')).not.toBeNull();
    expect(barButtons()).toEqual(["Refill", "Cancel"]);
  });

  it("names a fractional wheat charge as charged, covered or short", () => {
    const bar = (wheat: { cost: number; held: number }) =>
      root.render(
        <OrderBar
          kind="move"
          stamina={covered}
          wheat={{ ...wheat, wait: undefined }}
          onCancel={() => {}}
          onGo={() => {}}
        />,
      );
    const wheatChip = () =>
      [...host.querySelectorAll('[role="img"]')]
        .map((chip) => chip.getAttribute("aria-label"))
        .find((label) => label?.startsWith("Wheat"));

    // 30 troops' step at 0.02 wheat each.
    act(() => bar({ cost: 0.6, held: 10 }));
    expect(wheatChip()).toBe("Wheat −<1");
    // Short under a unit: what is held reads as held, below what is needed.
    act(() => bar({ cost: 0.6, held: 0.5 }));
    expect(wheatChip()).toBe("Wheat 0.5 / 0.6");
  });

  describe("a cost on either side of its rounding", () => {
    const explore = (wheat: { cost: number; held: number }, onGo = vi.fn()) => {
      act(() =>
        root.render(
          <OrderBar
            kind="explore"
            stamina={{ cost: 21, held: 120, wait: undefined }}
            wheat={{ ...wheat, wait: undefined }}
            onCancel={() => {}}
            onGo={onGo}
          />,
        ),
      );
      return onGo;
    };
    const wheatChip = () => host.querySelector('[aria-label^="wheat "]')!.getAttribute("aria-label");
    const buttons = barButtons;

    // QA's 28.15 wheat (563 troops at 0.05 a step) rounds to 28; held just under it must not read as 28 of 28.
    it.each([
      [28, "Wheat 28 / 28.2"],
      [28.1, "Wheat 28.1 / 28.2"],
      [28.149, "Wheat 28.1 / 28.2"],
    ])("never reads a short %s of 28.15 as met, and offers only Cancel", (held, chip) => {
      const onGo = explore({ cost: 28.15, held });
      expect(wheatChip()).toBe(chip);
      expect(buttons()).toEqual(["Cancel"]);
      act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
      expect(onGo).not.toHaveBeenCalled();
    });

    it.each([28.15, 28.2, 28.99])("takes a covered %s of 28.15 at its rounded charge, once", (held) => {
      const onGo = explore({ cost: 28.15, held });
      expect(wheatChip()).toBe("Wheat −28");
      act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
      expect(onGo).toHaveBeenCalledOnce();
    });

    it("tells a short compact cost from what is held", () => {
      explore({ cost: 12_449, held: 12_440 });
      expect(wheatChip()).toBe("Wheat 12,440 / 12,449");
    });
  });

  it("confirms on Enter and takes the key, but never while the player types", () => {
    const onGo = vi.fn();
    act(() =>
      root.render(
        <>
          <input aria-label="message" />
          <OrderBar
            kind="move"
            stamina={covered}
            wheat={{ cost: 4, held: 4_410, wait: undefined }}
            onCancel={() => {}}
            onGo={onGo}
          />
        </>,
      ),
    );
    const typed = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    host.querySelector("input")!.dispatchEvent(typed);
    expect(onGo).not.toHaveBeenCalled();
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    document.body.dispatchEvent(enter);
    expect(onGo).toHaveBeenCalledTimes(1);
    expect(enter.defaultPrevented).toBe(true);
  });

  it("turns a short cost ember with its exact wait, and takes the verb away", () => {
    act(() =>
      root.render(
        <OrderBar
          kind="move"
          stamina={covered}
          wheat={{ cost: 300, held: 40, wait: 4 * 60 }}
          onCancel={() => {}}
          onGo={() => {}}
        />,
      ),
    );
    const wheat = host.querySelector('[aria-label="Wheat 40 / 300"]');
    expect(wheat?.getAttribute("data-tone")).toBe("bad");
    expect(host.querySelector('[aria-label="left 4m"]')).not.toBeNull();
    expect(barButtons()).toEqual(["Cancel"]);
  });

  it("waits for wheat at the farms' rate, none for wheat already held or unknown, and says when none is coming", () => {
    expect(realmWait(40, 100, 900)).toBe(240);
    expect(realmWait(100, 100, 900)).toBeUndefined();
    expect(realmWait(undefined, 100, 900)).toBeUndefined();
    expect(realmWait(40, 100, 0)).toBe("never");
    expect(realmWait(40, 100, undefined)).toBe("never");
  });
});

describe("the chat key", () => {
  const Chat = ({ onOpen }: { onOpen: () => void }) => {
    const pane = useChatKey(onOpen);
    return (
      <section ref={pane}>
        <input aria-label="message" />
      </section>
    );
  };
  const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });

  it("opens chat on Enter and puts the cursor in its field", () => {
    const onOpen = vi.fn();
    act(() => root.render(<Chat onOpen={onOpen} />));
    act(() => void document.body.dispatchEvent(enter()));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(host.querySelector("input"));
  });

  it("leaves an Enter that a preview's verb took, and one typed in a field", () => {
    const onOpen = vi.fn();
    act(() => root.render(<Chat onOpen={onOpen} />));
    const taken = enter();
    taken.preventDefault();
    act(() => void document.body.dispatchEvent(taken));
    act(() => void host.querySelector("input")!.dispatchEvent(enter()));
    expect(onOpen).not.toHaveBeenCalled();
  });
});

it.each([81, 84, 85])("shows the last %ih day with its real countdown and no tomorrow", (hours) => {
  const endAt = hours * 3600;
  const calendar = { seed: 0x5eedn, startMainAt: 0, scheduledEndAt: endAt, endAt, dayUnitSeconds: 7200 };
  const clock = dayClock(calendar, endAt - 600);
  const day = hours === 81 ? 10 : 11;
  expect(clock).toMatchObject({ day, endsAt: endAt, secondsLeft: 600, tomorrowSeconds: undefined, tone: "ember" });
  const markup = renderToStaticMarkup(<DayPill clock={clock} />);
  expect(markup).toContain(`aria-label="Day ${day}`);
  expect(text(markup)).toContain("10m");
  expect(markup).not.toContain("Tomorrow");
  expect(seasonDay(calendar, endAt - 1)).toEqual({ day, lastDay: day });
  const start = (hours === 81 ? 68 : 80) * 3600;
  expect(dayBounds(calendar, endAt + 1, day)).toEqual({ start, end: endAt });
  expect(endedDay(calendar, endAt)).toBeNull();
  expect(dayClock(calendar, endAt).day).toBeUndefined();
});

describe("the offline banner", () => {
  afterEach(() => {
    useConnectionStore.getState().setGlobalStatus("connected");
  });

  it("offers no retry while the client retries by itself, and one that retries once it gave up", () => {
    const onRetry = vi.fn();
    act(() => root.render(<OfflineBanner state="reconnecting" onAct={onRetry} />));
    const reconnecting = host.querySelector<HTMLElement>('[data-offline-banner][role="alert"]')!;
    expect(reconnecting.dataset.state).toBe("reconnecting");
    expect(reconnecting.querySelector("button")).toBeNull();
    act(() => root.render(<OfflineBanner state="lost" onAct={onRetry} />));
    const lost = host.querySelector<HTMLElement>('[data-offline-banner][role="alert"]')!;
    expect(lost.dataset.state).toBe("lost");
    act(() => lost.querySelector<HTMLButtonElement>("button")!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("tells a player whose game moved to a release this client cannot read that a new version is out, and reloads on its button", () => {
    const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => undefined);
    useConnectionStore.getState().setGlobalStatus("outdated");
    act(() => root.render(<OfflineNotice />));
    const notice = host.querySelector<HTMLElement>('[data-offline-banner][role="alert"]')!;
    expect(notice.dataset.state).toBe("outdated");
    expect(notice.textContent).toBe(`${wordTable.offlineBanner.newVersion}${wordTable.settings.reload}`);
    act(() => notice.querySelector<HTMLButtonElement>("button")!.click());
    expect(reload).toHaveBeenCalledWith("new-version");
    reload.mockRestore();
  });

  it("draws one notice that follows the stream: none while connected, reconnecting, then lost", () => {
    const notices = () => [...host.querySelectorAll<HTMLElement>("[data-offline-banner]")].map((n) => n.dataset.state);
    useConnectionStore.getState().setGlobalStatus("connected");
    act(() => root.render(<OfflineNotice />));
    expect(notices()).toEqual([]);

    useConnectionStore.getState().setGlobalStatus("reconnecting");
    act(() => root.render(<OfflineNotice />));
    expect(notices()).toEqual(["reconnecting"]);

    useConnectionStore.getState().setGlobalStatus("failed");
    act(() => root.render(<OfflineNotice />));
    expect(notices()).toEqual(["lost"]);
  });
});
