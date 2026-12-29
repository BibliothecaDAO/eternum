import { stoodAt } from "@/testing/stood-at";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { seenText } from "@/testing/frontier/drawn-sheet";
import { nonEmpty } from "@/testing/non-empty";
import { FigureRoll } from "@/three/ui/figure-roll";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { NativeFactStore, SHOP_ITEM_KINDS } from "@bibliothecadao/eternum/game-client";
import { aspectName, rankName, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

import { GAME_FAMILIES } from "../../../../../../../config/source/common/native-preset-modes";
import { type StoreReading, storeLine } from "../hud/status-strip";
import { FRONTIER_STORES, isTroopStore, STORE_KINDS } from "../stores";
import { readRealmBag } from "../value/shop-items";
import type { BaneCut } from "./bane-cut";
import { storeCard } from "./store-card";
import { stockStrip } from "./top-bar";
import { realmCard, realmCardInside } from "./realm-card";
import { type RealmCardFacts, realmCardView } from "./realm-card-view";

const look = hudLook("frontier", false);
const CARD_WIDTH = 320;
const CARD_ROOM = 640;

const store = (kind: StoreReading["kind"], amount: number | undefined, limit?: number, perHour?: number) =>
  ({ kind, amount, limit, perHour, tone: "calm", flyTarget: `test-${kind}` }) satisfies StoreReading;

const FACTS: RealmCardFacts = {
  name: "Duskbite",
  sealed: false,
  kind: "realm",
  level: 1,
  stores: [store("essence", 18_250), store("labor", 9_640, 18_000, 600)],
  fragments: 250,
  lords: 0n,
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => {
  clear?.();
  clear = undefined;
});

const draw = (facts: Partial<RealmCardFacts>, cut?: BaneCut) => {
  clear?.();
  const view = realmCardView({ ...FACTS, ...facts }, look, new FigureRoll(() => true), cut);
  const drawn = drawPart(look, realmCard(look, view, CARD_WIDTH, CARD_ROOM));
  clear = drawn.clear;
  const { surface } = drawn;
  const cell = (kind: string) => surface.querySelector<HTMLElement>(`[data-store="${kind}"]`)!;
  return { surface, cell, castle: () => surface.querySelector<HTMLElement>("[data-realm-castle]") };
};

it("shows every store in order with its spoken amount, LORDS and Fragments among them", () => {
  const card = draw({ stores: STORE_KINDS.map((kind) => store(kind, 100, 6_000, 600)) });
  expect([...card.surface.querySelectorAll("[data-store]")].map((tile) => tile.getAttribute("data-store"))).toEqual([
    ...STORE_KINDS.filter((kind) => !isTroopStore(kind)),
    "fragments",
    "lords",
    ...STORE_KINDS.filter(isTroopStore),
  ]);
  for (const kind of nonEmpty(STORE_KINDS)) {
    expect(card.cell(kind).getAttribute("aria-label")).toBe(storeLine(store(kind, 100, 6_000, 600)));
    expect(seenText(card.cell(kind))).toContain(FRONTIER_STORES[kind].word);
  }
  expect(card.cell("labor").textContent).toContain("+10/min");
});

it.each([true, false])(
  "shows the card's live rate and only the amount for an idle store on the plate (phone %s)",
  (phone) => {
    const card = draw({});
    const roll = new FigureRoll(() => true);
    const style = hudLook("frontier", phone);
    const view = realmCardView(FACTS, style, roll, undefined);
    const plate = drawPart(style, stockStrip(style, view, phone ? 280 : 520, vi.fn()));
    try {
      const cell = (kind: string) => plate.surface.querySelector(`[data-store="${kind}"]`)!;
      expect(card.cell("labor").textContent).toContain("+10/min");
      expect(cell("labor").textContent).toContain("+10/min");
      expect(cell("essence").textContent).toContain(view.stores[0]!.value);
      expect(cell("essence").textContent).not.toContain("/min");
    } finally {
      plate.clear();
    }
  },
);

it("widens the plate for whole names and drops their row only when it would crowd the dial", () => {
  const style = hudLook("frontier", false, 17);
  const stores = STORE_KINDS.map((kind) => store(kind, 100));
  const view = realmCardView({ ...FACTS, stores }, style, new FigureRoll(() => true), undefined);
  const measure = (room: number, names: boolean) => {
    const plate = drawPart(style, column([stockStrip(style, view, room, vi.fn())], { align: "start" }));
    try {
      for (const cell of nonEmpty(view.stores)) {
        const shown = plate.surface.querySelector<HTMLElement>(`[data-store="${cell.key}"]`)!;
        expect(shown.getAttribute("aria-label")).toBe(cell.label);
        expect(seenText(shown)).toBe(cell.value! + (names ? cell.caption!.text : ""));
      }
      return stoodAt(plate.surface.querySelector<HTMLElement>("[data-frame-realm]")!);
    } finally {
      plate.clear();
    }
  };
  const full = measure(340, true);
  const compact = measure(280, false);
  expect(full.right - full.left).toBeGreaterThan(280);
  expect(full.right - full.left).toBeLessThanOrEqual(340);
  expect(compact.foot - compact.top).toBeLessThan(full.foot - full.top);
});

it("keeps the failed wallet reading and production rate when store names drop", () => {
  const style = hudLook("frontier", false, 17);
  const stores = STORE_KINDS.map((kind) => store(kind, 100, 6000, kind === "labor" ? 600 : 0));
  const view = realmCardView({ ...FACTS, stores, lords: "failed" }, style, new FigureRoll(() => true), undefined);
  const plate = drawPart(style, stockStrip(style, view, 280, vi.fn()));
  clear = plate.clear;
  const cell = (kind: string) => seenText(plate.surface.querySelector(`[data-store="${kind}"]`)!);
  expect(cell("lords")).toBe(sharedWords.unknown + words.realmCard.noAnswer);
  expect(cell("labor")).toBe("100+10/min");
  expect(cell("essence")).toBe("100");
});

it("centres an idle row on the phone and aligns amounts when only one store produces", () => {
  const style = hudLook("frontier", true);
  const drawStores = (perHour: number) => {
    const facts = { ...FACTS, stores: [store("essence", 20), store("labor", 100, 1_000, perHour)] };
    const view = realmCardView(facts, style, new FigureRoll(() => true), undefined);
    const plate = drawPart(style, stockStrip(style, view, 280, vi.fn()));
    try {
      const area = (selector: string) => stoodAt(plate.surface.querySelector<HTMLElement>(selector)!);
      const bar = area("[data-frame-realm]");
      const idle = area('[data-store="essence"]');
      const labor = area('[data-store="labor"]');
      expect(idle.top).toBe(labor.top);
      expect(idle.top - bar.top).toBeCloseTo(bar.foot - labor.foot, 0);
      return idle.top - bar.top;
    } finally {
      plate.clear();
    }
  };
  expect(drawStores(0)).toBeGreaterThan(drawStores(600));
});

it("opens the shop from Fragments, known or not", () => {
  const onShop = vi.fn();
  const known = draw({ onShop }).cell("fragments");
  expect(known.getAttribute("aria-label")).toBe(words.shop.fragments(250));
  known.click();
  const unread = draw({ onShop, fragments: null }).cell("fragments");
  expect(unread.getAttribute("aria-label")).toBe(sharedWords.fragments.other);
  expect(unread.textContent).toContain(sharedWords.unknown);
  unread.click();
  expect(onShop).toHaveBeenCalledTimes(2);
});

it("names the realm, its Aspect and its rank, and a word under every troop", () => {
  const { surface, cell } = draw({
    aspect: 1,
    orderId: 1,
    level: 0,
    stores: STORE_KINDS.map((kind) => store(kind, 100, 6_000)),
  });
  expect(surface.querySelector("h2")!.textContent).toBe("Duskbite");
  expect(surface.textContent).toContain(`${aspectName(1)} · ${rankName(0)}`);
  for (const kind of nonEmpty(STORE_KINDS.filter(isTroopStore)))
    expect(cell(kind).textContent).toContain(FRONTIER_STORES[kind].word);
});

it("raises the realm while it can pay, says why it cannot, and takes no press while the rank is sent", () => {
  const onUpgrade = vi.fn();
  draw({ rankUp: { name: rankName(2), sending: false, onUpgrade } })
    .castle()!
    .click();
  expect(onUpgrade).toHaveBeenCalledTimes(1);

  const refusal = "Needs 12,000 Labor, have 9,640";
  const locked = draw({
    rankUp: { name: rankName(3), need: { of: "labor", amount: 12_000 }, refusal, sending: false },
  }).castle()!;
  expect(locked.tagName).toBe("SPAN");
  expect(locked.textContent).toContain(`${words.realmCard.needs} 12K`);
  expect(locked.getAttribute("aria-label")).toBe(`${words.upgrade} · ${rankName(3)}: ${refusal}`);

  const sending = draw({ rankUp: { name: rankName(2), sending: true, onUpgrade } }).castle()!;
  expect(sending.textContent).toContain(words.upgrading);
  sending.click();
  expect(onUpgrade).toHaveBeenCalledTimes(1);

  expect(draw({ level: 3 }).castle()).toBeNull();
});

it("shows the LORDS being read, then their amount, or says the read had no answer", () => {
  const spoken = (lords: RealmCardFacts["lords"]) => draw({ lords }).cell("lords").getAttribute("aria-label");
  expect(spoken("reading")).toBe(`${sharedWords.lords}: ${words.realmCard.lordsReading}`);
  expect(spoken("failed")).toBe(`${sharedWords.lords}: ${words.realmCard.lordsUnread}`);
  expect(spoken(1_000n * 10n ** 18n)).toBe(`${sharedWords.lords} 1K`);
  expect(spoken((10n ** 18n * 9n) / 10n)).toBe(`${sharedWords.lords} 0.9`);
  expect(spoken(null)).toBe(sharedWords.lords);
});

it("lays the player's bag out, the Seal with the season's items only, and opens the shop from an item", () => {
  const account = 0x111n;
  const onShop = vi.fn();
  const inSeason = new NativeFactStore();
  inSeason.applyFacts([
    { model: "AccountItem", key: "0x17e0", value: { game_id: 1, account, item_kind: "StaminaRefill", count: 2 } },
    { model: "Seal", key: "0x5ea1", value: { game_id: 1, account, granted_at: "1" } },
    { model: "CurrentSeason", key: "0x5ea2", value: { family: GAME_FAMILIES.blitz, season_game_id: 1 } },
  ] as never);
  const held = draw({ bag: readRealmBag(inSeason, 1, account), onShop }).surface;
  const items = [...held.querySelectorAll<HTMLElement>("[data-bag-item]")];
  expect(items.map((item) => item.getAttribute("data-bag-item"))).toEqual([...SHOP_ITEM_KINDS]);
  expect(items.map((item) => item.getAttribute("aria-label"))).toEqual(
    SHOP_ITEM_KINDS.map((kind) => words.shop.itemCount(kind, kind === "StaminaRefill" ? 2 : 0)),
  );
  expect(held.querySelector("[data-bag-seal]")?.getAttribute("aria-label")).toBe(words.shop.sealHolder);
  items[1]!.click();
  expect(onShop).toHaveBeenCalledTimes(1);

  const bagOf = (family?: number, season_game_id?: number) => {
    const facts = new NativeFactStore();
    if (family !== undefined)
      facts.applyFacts([{ model: "CurrentSeason", key: "0x5ea3", value: { family, season_game_id } }] as never);
    const { surface } = draw({ bag: readRealmBag(facts, 1, account) });
    expect(surface.querySelector("[data-bag-seal]")).toBeNull();
    return [...surface.querySelectorAll("[data-bag-item]")].map((item) => item.getAttribute("data-bag-item"));
  };
  const outsideTheSeason = ["StaminaRefill", "OathReroll", "FillRelics"];
  expect(bagOf()).toEqual(outsideTheSeason);
  expect(bagOf(GAME_FAMILIES.blitz, 2)).toEqual(outsideTheSeason);
  expect(bagOf(GAME_FAMILIES.frontier, 1)).toEqual(outsideTheSeason);
  expect(draw({}).surface.querySelector("[data-bag-item]")).toBeNull();
});

it("marks the rate a bane cuts and says the bane after the store, and leaves a store with no rate alone", () => {
  const cut: BaneCut = { kind: "Worker", mark: "▾", line: "Ash Fall", icon: "bane-world" };
  const card = draw({}, cut);
  expect(card.cell("labor").textContent).toContain("+10/min");
  expect(card.cell("labor").dataset.baneSign).toBe(cut.mark);
  expect(card.cell("labor").getAttribute("aria-label")).toBe(`${storeLine(FACTS.stores[1]!)} · Ash Fall`);
  expect(card.cell("essence").getAttribute("aria-label")).toBe(storeLine(FACTS.stores[0]!));
});

it("leaves the picked store's rate to its lines below, and still speaks it", () => {
  const laborCell = (openStore?: RealmCardFacts["openStore"]) => draw({ onStore: vi.fn(), openStore }).cell("labor");
  expect(seenText(laborCell())).toBe(`${FRONTIER_STORES.labor.word}+10/min9.6K`);
  const picked = laborCell("labor");
  expect(seenText(picked)).toBe(`${FRONTIER_STORES.labor.word}9.6K`);
  expect(picked.getAttribute("aria-label")).toBe(storeLine(FACTS.stores[1]!));
});

it("leaves the labor the castle alone makes uncut on a bane day", () => {
  const cut: BaneCut = { kind: "Worker", mark: "▾", line: "Ash Fall", icon: "bane-world" };
  const labor = store("labor", 9_640, 18_000, 600);
  const cell = draw({ stores: [{ ...labor, castleOnly: true }] }, cut).cell("labor");
  expect(cell.textContent).toContain("+10/min");
  expect(cell.dataset.baneSign).toBeUndefined();
  expect(cell.getAttribute("aria-label")).toBe(storeLine(labor));
});

it("opens production directly between the selected store and the next balance", () => {
  const onStore = vi.fn();
  const closed = draw({ onStore });
  closed.cell("labor").click();
  expect(onStore).toHaveBeenCalledWith("labor");
  const detail = storeCard(
    look,
    {
      line: {
        kind: "labor",
        held: 9_640,
        limit: 18_000,
        perHour: 600,
        fullIn: undefined,
        noBuilding: false,
        tone: "calm",
      },
      spend: vi.fn(),
      build: vi.fn(),
    },
    realmCardInside(look, CARD_WIDTH),
  );
  const { surface, cell } = draw({ onStore, openStore: "labor", storeCard: detail });
  const panel = surface.querySelector<HTMLElement>('[data-store-card="labor"]')!;
  expect(cell("labor").getAttribute("aria-expanded")).toBe("true");
  expect(seenText(panel)).toContain("+10/min");
  expect(stoodAt(panel).top).toBe(stoodAt(cell("labor")).foot);
  expect(stoodAt(panel).foot).toBeLessThanOrEqual(stoodAt(cell("fragments")).top);
});
