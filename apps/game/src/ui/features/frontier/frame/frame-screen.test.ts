import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { useFramePart } from "@/hooks/use-frame-part";
import { drawInterfaceFrame } from "@/testing/drawn-frame";
import { screen } from "@/testing/screen";
import { gameLayers } from "@/three/game-ui/game-layers";
import { publishCameraView, forgetCameraView, readCameraView } from "@/three/scenes/worldmap-camera-view";
import { FigureRoll } from "@/three/ui/figure-roll";
import { useFrame } from "./use-frame";
import { picturesOf } from "@/testing/game-interface";
import { iconUrl, armyFaceMeaning } from "@/ui/design-system/icon-meaning";
import { kitOf } from "@/three/ui/ui-kit";
import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { pageLeft, pageTop, stoodAt } from "@/testing/stood-at";
import { hudLook } from "@/three/ui/hud-look";
import { sizeWithin, UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column, row } from "@/three/ui/ui-node";
import { DESKTOP_RAIL, matchWindow } from "@/three/game-ui/frame-places";
import { matchScaleFor } from "@/three/game-ui/hud-scale";
import { DESKTOP_MIN_PX, HUD_LAYOUT, HUD_MAP_LEAST_SHARE } from "@/tokens";
import { ARMY_FACES } from "@/ui/design-system/army-face";
import { words } from "@/ui/design-system/kit/words";
import { seenText } from "@/testing/frontier/drawn-sheet";
import { chooseLanguage } from "@/language";
import { formatShort, languages, layerName, sharedWords } from "@bibliothecadao/types";
import { describe, afterEach, beforeAll, expect, it, vi } from "vitest";

import { cartChip } from "../cart/cart-screen";
import { dayClock } from "../hud/day-clock";
import { armiesAtTheFoot } from "./army-slots";
import type { ArmyView, OpenSlotView, SlotView } from "./army-view";
import { type FrameGroups, frameScreen, type FrameView } from "./frame-screen";
import { dayStand } from "./day-stand";
import { placeDoors, placePlate } from "./places";
import { RADIUS } from "./minimap-layout";
import { dayPlate, stockStrip } from "./top-bar";
import { HUD_SEATS, type HudCorner, type HudGroup, type HudSeat, type HudSeats } from "./hud-seats";

const look = hudLook("frontier", false);
const PLATE = "plate";
const PLATE_HEIGHT = 54;
const phoneLook = hudLook("frontier", true);
const MINIMAP_HEIGHT = 304;
const LEAST_ARMY_WIDTH = 56;

const army = (id: number): ArmyView => ({
  kind: "army",
  id,
  label: `${id},000`,
  number: id,
  name: words.troops,
  icon: armyFaceMeaning(ARMY_FACES[0]!),
  stamina: undefined,
  troops: `${id},000`,
  side: "own",
  selected: false,
  oathWaiting: false,
  pick: () => {},
});

const standing = (label: string, height: number) => column([], { height, element: { tag: "section", label } });

const EMPTY: FrameGroups = {
  stock: null,
  clock: null,
  visitors: null,
  switch: null,
  places: null,
  watching: null,
  armies: null,
  tray: null,
  power: null,
  visit: null,
  realmCard: null,
  menu: null,
};

const drainOf = (loss: number) => ({
  line: words.deep.poisonPanel(loss, "1m", "4m"),
  fullestFirst: [
    words.deep.poisonToken(loss, "min"),
    words.deep.poisonTokenShort(loss, "min"),
    words.deep.poisonTokenBare(loss),
  ] as const,
});

const desktop: FrameView = {
  form: "desktop",
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  noticeFoot: 0,
  partIn: (name) => (name === "minimap" ? { build: () => standing(words.hud.minimap, MINIMAP_HEIGHT) } : null),
  coveredByWeb: false,
  picked: "nothing",
  groups: {
    ...EMPTY,
    switch: () => standing(PLATE, PLATE_HEIGHT),
    armies: ({ width }) => armiesAtTheFoot(look, [1, 2, 3, 4, 5, 6].map(army), width),
  },
  layers: null,
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const armyRow = (look: typeof phoneLook, slots: Parameters<typeof armiesAtTheFoot>[1], width: number) =>
  armiesAtTheFoot(look, slots, width);

const HEAD_HALF = 0.17;

it.each([true, false])("keeps the depth list above its desktop switch, on map %s", (onMap) => {
  const view: FrameView = {
    ...desktop,
    groups: {
      ...desktop.groups,
      armies: onMap ? desktop.groups.armies : null,
      switch: () => standing(PLATE, DESKTOP_RAIL.tools),
    },
    layers: { middle: 160, draw: (width) => ({ ...standing(words.mapView, 240), width }) },
  };
  const drawn = drawPart(look, frameScreen(look, view, 1024, 600));
  clear = drawn.clear;
  const box = (name: string) => stoodAt(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!);
  expect(box(words.mapView).foot).toBeLessThan(box(PLATE).top);
  expect(box(words.mapView).top).toBeGreaterThanOrEqual(0);
});

it.each([
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
])("stands six armies in one row at the foot of a computer, clear of the minimap (%ix%i)", (width, height) => {
  const drawn = drawPart(look, frameScreen(look, desktop, width, height));
  clear = drawn.clear;
  const armies = drawn.surface.querySelector<HTMLElement>(`[aria-label="${words.armies}"]`)!;
  const minimap = drawn.surface.querySelector<HTMLElement>(`section[aria-label="${words.hud.minimap}"]`)!;
  const buttons = [...armies.querySelectorAll("button")].map((button) => pageTop(button));
  expect(buttons).toHaveLength(6);
  expect(new Set(buttons).size).toBe(1);
  for (const button of nonEmpty([...armies.querySelectorAll("button")]))
    expect(parseFloat(button.style.width)).toBeGreaterThanOrEqual(LEAST_ARMY_WIDTH);
  const foot = stoodAt(armies);
  const map = stoodAt(minimap);
  expect(foot.left >= map.right || foot.top >= map.foot).toBe(true);
  expect(foot.left).toBeGreaterThanOrEqual(0);
  expect(foot.foot).toBeLessThanOrEqual(height);
  expect(stoodAt(minimap).foot).toBeLessThanOrEqual(height);
});

it.each([
  [1024, 600],
  [1366, 480],
  [1366, 600],
  [1366, 625],
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
])("keeps desktop shortcuts clear of the minimap and badges at %ix%i", (width, height) => {
  const scale = matchScaleFor(width, height);
  const keys = ["research", "season", "shop", "settings"] as const;
  const places = ({ width }: { width: number }) =>
    placeDoors(
      look,
      keys.map((key) => ({ key, label: key, spoken: key, current: false, press: vi.fn() })),
      width,
    );
  const view: FrameView = {
    ...desktop,
    partIn: (name) =>
      name === "minimap" ? { build: () => ({ ...standing(words.hud.minimap, RADIUS * 2), width: RADIUS * 2 }) } : null,
    groups: {
      ...desktop.groups,
      switch: () => standing(PLATE, DESKTOP_RAIL.tools),
      places,
      power: () => standing("power", 46),
      visitors: () => standing("visitors", 44),
    },
  };
  const drawn = drawPart(look, frameScreen(look, view, Math.floor(width / scale), Math.floor(height / scale)));
  clear = drawn.clear;
  const shortcuts = [...drawn.surface.querySelectorAll<HTMLElement>("[data-place-key]")];
  expect(shortcuts.map((one) => one.dataset.placeKey)).toEqual(keys);
  const boxes = shortcuts.map((one) => stoodAt(one));
  const page = { width: Math.floor(width / scale), height: Math.floor(height / scale), headInset: 0, footInset: 0 };
  const dialog = matchWindow(page, false);
  const settings = boxes[3]!;
  expect(
    settings.foot <= dialog.page.headInset + DESKTOP_RAIL.edge ||
      settings.right <= page.width - DESKTOP_RAIL.edge - dialog.width,
  ).toBe(true);
  expect(boxes[1]!.right).toBeLessThan(Math.floor(width / scale) / 2 - 57);
  expect(boxes[2]!.left).toBeGreaterThan(Math.floor(width / scale) / 2 + 57);
  const map = drawn.surface.querySelector<HTMLElement>(`section[aria-label="${words.hud.minimap}"]`)!;
  const power = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="power"]')!);
  const visitors = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="visitors"]')!);
  expect(visitors.top).toBeGreaterThanOrEqual(DESKTOP_RAIL.top);
  expect(power.top).toBeGreaterThanOrEqual(visitors.foot);
  for (const box of nonEmpty(boxes)) {
    expect(box.top).toBe(64);
    expect(box.foot - box.top).toBeGreaterThanOrEqual(32);
    expect(box.foot <= stoodAt(map).top || box.left >= stoodAt(map).right).toBe(true);
    expect(box.foot).toBeLessThanOrEqual(Math.floor(height / scale));
  }
});

const openSlot = (id: number): OpenSlotView => ({
  kind: "open",
  key: `slot-${id}`,
  tip: words.startsOn(`Army ${id}`, "7/150", false),
  oaths: [],
  keptOaths: 0,
  lit: false,
  deploy: () => {},
});

it.each(["phone", "desktop"])("shows stamina only on deployed armies on %s", (form) => {
  const slots = [
    ...[150, 75].map((current, i) => ({
      ...army(i + 1),
      stamina: { current, max: 150, perExplore: 30 },
    })),
    openSlot(3),
  ];
  const drawn =
    form === "phone"
      ? drawPart(phoneLook, armyRow(phoneLook, slots, 360))
      : drawPart(look, armiesAtTheFoot(look, slots, 720));
  clear = drawn.clear;
  expect(drawn.surface.textContent).toContain(words.deployWord);
  const bars = [...drawn.surface.querySelectorAll("[aria-valuenow]")];
  expect(bars.map((bar) => [bar.getAttribute("aria-valuenow"), bar.getAttribute("aria-valuemax")])).toEqual([
    ["150", "150"],
    ["75", "150"],
  ]);
});

it.each([
  ["armies", 344, army],
  ["armies", 374, army],
  ["open slots", 344, openSlot],
  ["open slots", 374, openSlot],
])(
  "stands six %s in the middle of a phone's strip, each stamina bar inside it (%i)",
  (_kind, width, slotOf: (id: number) => SlotView) => {
    const strip = armyRow(
      hudLook("frontier", true),
      [1, 2, 3, 4, 5, 6].map((id) => slotOf(id)),
      width,
    );
    const placed = new UiLayout(
      () => ({ first: 0, held: null }),
      () => column([]),
    ).place(strip, 0, 0, width, 200);
    const flat = (box: UiPlaced): UiPlaced[] => [box, ...box.children.flatMap(flat)];
    const tokens = flat(placed).find(({ children }) => children.length === 6)!.children;
    const [first, last] = [tokens[0]!, tokens[5]!];
    expect(first.x).toBeCloseTo(width - last.x - last.width);
    for (const token of nonEmpty(tokens)) {
      const parts = flat(token);
      for (const part of nonEmpty(parts))
        expect([part.x >= token.x - 0.5, part.x + part.width <= token.x + token.width + 0.5]).toEqual([true, true]);
    }
  },
);

it("keeps a lone waiting cart at its measured width on a phone", () => {
  const cart = cartChip(5 * 3600, false, () => {}, phoneLook);
  const view: FrameView = {
    ...desktop,
    form: "phone",
    groups: { ...EMPTY, visitors: () => [cart] },
    partIn: () => null,
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 390, 844));
  clear = drawn.clear;
  const box = stoodAt(drawn.surface.querySelector<HTMLElement>("[data-cart]")!);
  expect(box.right - box.left).toBeCloseTo(sizeWithin(cart, Infinity).width);
});

it.each([
  [DESKTOP_MIN_PX, 768],
  [1280, 1024],
  [1440, 900],
])("keeps the gate, chat and wide panels clear of lessons at %ix%i", (pixels, tall) => {
  const scale = matchScaleFor(pixels, tall);
  const width = Math.floor(pixels / scale);
  const height = Math.floor(tall / scale);
  for (const onMap of [false, true]) {
    const view: FrameView = {
      ...desktop,
      groups: onMap ? desktop.groups : EMPTY,
      partIn: (name) => {
        if (name === "chat" || name === "lesson") return { build: ({ width }) => ({ ...standing(name, 160), width }) };
        return onMap ? desktop.partIn(name) : null;
      },
    };
    const drawn = drawPart(look, frameScreen(look, view, width, height));
    const box = (label: string) => stoodAt(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!);
    const lesson = box("lesson");
    expect(lesson.right).toBeLessThan(box("chat").left);
    expect(lesson.left).toBe(DESKTOP_RAIL.edge);
    expect(lesson.top).toBe(DESKTOP_RAIL.top);
    expect(lesson.right).toBeLessThan(width - DESKTOP_RAIL.edge - DESKTOP_RAIL.width);
    if (onMap) expect(lesson.foot).toBeLessThan(box(words.hud.minimap).top);
    drawn.clear();
  }
});

describe("a notice over a phone's map", () => {
  const lessonTopUnder = (noticeFoot: number) => {
    const phone = hudLook("frontier", true);
    const drawn = drawPart(
      phone,
      frameScreen(
        phone,
        {
          ...desktop,
          form: "phone",
          noticeFoot,
          groups: { ...EMPTY, clock: () => standing("bar", 28) },
          partIn: (name) => (name === "lesson" ? { build: () => standing("lesson", 120) } : null),
        },
        390,
        844,
      ),
    );
    const top = pageTop(drawn.surface.querySelector<HTMLElement>('section[aria-label="lesson"]'));
    drawn.clear();
    return top;
  };

  it("moves the lesson below it, and gives the lesson its place back once it goes", () => {
    expect([lessonTopUnder(0), lessonTopUnder(130), lessonTopUnder(0)]).toEqual([106, 138, 106]);
  });
});

const topBarFacts = () => {
  const clock = dayClock(
    { dayUnitSeconds: 14_400, seed: 1n, startMainAt: 0, scheduledEndAt: 6_048_000, endAt: 6_048_000 },
    3_600,
  );
  const stores = (["essence", "labor", "wheat"] as const).map((kind) => ({
    key: kind,
    name: kind,
    label: kind,
    attributes: { "data-store": kind },
    icon: kind,
    value: "143K",
    line: kind,
    tone: "calm" as const,
    flyTarget: kind,
  }));
  const bar = {
    sealed: false,
    name: "Temtinos",
    home: "realm" as const,
    crest: { icon: "labor" as const, color: look.tone.gold },
    rank: "Empire",
    troops: [],
    bag: [],
    stores,
  };
  return { bar, day: { clock, giftWaits: false, open: false, press: () => {} } };
};

it.each(sharedWords.layerNames)("keeps %s clear of the full day stand at the narrowest scaled desktop", (label) => {
  const { bar, day } = topBarFacts();
  const height = 900;
  const width = Math.floor(
    Math.min(
      ...Array.from({ length: 1920 - DESKTOP_MIN_PX + 1 }, (_, index) => {
        const pixels = DESKTOP_MIN_PX + index;
        return pixels / matchScaleFor(pixels, height);
      }),
    ),
  );
  const view: FrameView = {
    ...desktop,
    groups: {
      ...EMPTY,
      stock: (space) => stockStrip(look, bar, space.width, () => {}),
      clock: () => row([dayStand(look, { day, boons: [] })], { element: { tag: "section", label: "dial" } }),
      switch: () =>
        placePlate(look, {
          realm: { icon: bar.crest.icon, current: false, open: () => {} },
          layer: { icon: "realm", label, current: true, open: false, single: false, press: () => {} },
        }),
    },
  };
  const drawn = drawPart(look, frameScreen(look, view, width, height));
  clear = drawn.clear;
  const rect = (selector: string) => stoodAt(drawn.surface.querySelector<HTMLElement>(selector)!);
  const control = rect("[data-place-switch]");
  expect(control.top).toBeGreaterThanOrEqual(rect(`[aria-label="${bar.name}"]`).foot);
  expect(control.right).toBeLessThanOrEqual(rect('section[aria-label="dial"]').left);
});

it.each(languages)("shows the full two-digit day beside a waiting gift at 360px in %s", async (language) => {
  await chooseLanguage(language);
  try {
    const { day } = topBarFacts();
    const clock = { ...day.clock, day: 50 };
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: () => null,
      groups: { ...EMPTY, clock: () => dayPlate(phoneLook, { ...day, clock, giftWaits: true }, null) },
    };
    const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 360, 591));
    clear = drawn.clear;
    const crest = drawn.surface.querySelector('[role="timer"]')!.closest("button")!;
    const title = [...crest.querySelectorAll("span")].find((line) => line.textContent === words.dayName(clock.day))!;
    const gift = crest.querySelector<HTMLElement>('[role="img"]')!;
    expect(stoodAt(gift).foot).toBeLessThan(stoodAt(title).top);
    expect(crest.querySelector("[data-cut-words]")).toBeNull();
  } finally {
    await chooseLanguage("en");
  }
});

it.each(["ru", "de"] as const)("shows four large balances on the phone in %s", async (language) => {
  await chooseLanguage(language);
  try {
    const { bar } = topBarFacts();
    const amounts = [108000, 143000, 129000, 0].map((value) => formatShort(value));
    const stores = amounts.map((value, i) => ({ ...bar.stores[i % bar.stores.length]!, key: String(i), value }));
    const drawn = drawPart(
      phoneLook,
      stockStrip(phoneLook, { ...bar, stores }, 290, () => {}),
    );
    clear = drawn.clear;
    expect([...drawn.surface.querySelectorAll("[data-store]")].map(seenText)).toEqual(amounts);
    expect(drawn.surface.querySelector("[data-cut-words]")).toBeNull();
  } finally {
    await chooseLanguage("en");
  }
});

it("keeps the stores and the day whole at the top of a phone held sideways", () => {
  const [width, height] = [844, 390];
  const phoneLook = hudLook("frontier", true);
  const { bar, day } = topBarFacts();
  const view: FrameView = {
    ...desktop,
    form: "sideways",
    partIn: () => null,
    groups: {
      ...EMPTY,
      stock: (space) => stockStrip(phoneLook, bar, space.width, () => {}),
      clock: () => dayPlate(phoneLook, day, null),
    },
  };
  const drawn = drawPart(phoneLook, row([frameScreen(phoneLook, view, width, height)]));
  clear = drawn.clear;
  const plates = [...drawn.surface.querySelectorAll<HTMLElement>("button")].map(stoodAt);
  expect(plates).toHaveLength(2);
  expect(Math.min(...plates.map(({ left }) => left))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...plates.map(({ right }) => right))).toBeLessThanOrEqual(width);
});

describe("the phone's armies", () => {
  it("shows each army in its own gear in the dock", () => {
    const faces = [ARMY_FACES.find((face) => !face.skin)!, ARMY_FACES.find((face) => face.skin)!];
    const slots = faces.map((face, index) => ({ ...army(index + 1), icon: armyFaceMeaning(face) }));
    const pictures = picturesOf(armyRow(phoneLook, slots, 360));
    for (const slot of nonEmpty(slots)) expect(pictures).toContain(iconUrl(slot.icon));
  });

  it("name the layer an army stands in, and an army that is only watched", () => {
    const phoneLook = hudLook("frontier", true);
    const inTheVeil: ArmyView = { ...army(1), ethereal: 1 };
    const watched: ArmyView = { ...army(2), selected: true, pick: undefined };
    const drawn = drawPart(phoneLook, row([armyRow(phoneLook, [inTheVeil, army(3), watched], 360)]));
    clear = drawn.clear;
    const [veil, surface] = drawn.surface.querySelectorAll("button");
    const layerShown = [veil, surface].map((entry) => entry!.querySelector(`[aria-label="${layerName(1)}"]`) !== null);
    expect(layerShown).toEqual([true, false]);
    const group = drawn.surface.querySelector(`[role="group"][aria-label="${watched.label}"]`)!;
    expect([group.hasAttribute("data-selected"), group.hasAttribute("aria-pressed")]).toEqual([true, false]);
  });

  it("mark the army whose Oath waits, tell on an open slot how its army starts, and say when one is on its way", () => {
    const phoneLook = hudLook("frontier", true);
    const open = openSlot(2);
    const sent: OpenSlotView = { ...open, key: "slot-3", filling: words.deploying };
    const armies = [{ ...army(1), oathWaiting: true }, army(3)];
    const drawn = drawPart(phoneLook, row([armyRow(phoneLook, [...armies, open, sent], 360)]));
    clear = drawn.clear;
    const [waiting, calm, slot, onItsWay] = drawn.surface.querySelectorAll("button");
    expect([waiting, calm].map((each) => each!.hasAttribute("data-oath-waiting"))).toEqual([true, false]);
    expect(slot!.querySelector('[role="tooltip"]')?.textContent).toBe(open.tip);
    expect([slot, onItsWay].map((each) => each!.disabled)).toEqual([false, true]);
    expect([onItsWay!.getAttribute("aria-label"), onItsWay!.getAttribute("aria-busy")]).toEqual([
      words.deploying,
      "true",
    ]);
    expect(onItsWay!.textContent).toContain("…");
  });

  it.each([
    [344, 1, 2_000],
    [344, 4, 12_400],
    [344, 5, 2_000],
    [344, 5, 12_400],
    [344, 6, 2_000],
    [344, 6, 12_400],
    [374, 5, 2_000],
    [374, 6, 12_400],
  ])(
    "tells each loss on the page, off every head and every other loss (row %i, %i armies, %i)",
    (width, count, loss) => {
      const phoneLook = hudLook("frontier", true);
      const drain = drainOf(loss);
      const armies = Array.from({ length: count }, (_, at) => ({
        ...army(at + 1),
        drain,
      }));
      const drawn = drawPart(phoneLook, row([armyRow(phoneLook, armies, width)]));
      clear = drawn.clear;
      const plates = [...drawn.surface.querySelectorAll<HTMLElement>("[data-poison]")].map(stoodAt);
      const heads = [...drawn.surface.querySelectorAll<HTMLElement>("[data-stands-out]:not([data-poison])")]
        .map(stoodAt)
        .map(({ left, right, top }) => {
          const [middle, half] = [(left + right) / 2, (right - left) * HEAD_HALF];
          return { left: middle - half, right: middle + half, top };
        });
      expect([plates.length, heads.length]).toEqual([count, count]);
      for (const plate of nonEmpty(plates)) {
        expect(plate.left).toBeGreaterThanOrEqual(0);
        expect(plate.right).toBeLessThanOrEqual(width);
        const covered = heads.filter(
          (head) => plate.left < head.right && plate.right > head.left && plate.foot > head.top,
        );
        expect(covered).toEqual([]);
        const over = plates.filter((other) => other !== plate && plate.left < other.right && plate.right > other.left);
        expect(over).toEqual([]);
      }
    },
  );

  it("stay on the page under the open list of layers, each with the whole figure its poison costs it", () => {
    const phoneLook = hudLook("frontier", true);
    const poisoned: ArmyView = {
      ...army(1),
      drain: drainOf(300),
    };
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: () => null,
      groups: { ...EMPTY, armies: ({ width }) => armyRow(phoneLook, [poisoned], width) },
      layers: {
        middle: 120,
        draw: (width) => column([], { width, height: 200, element: { tag: "div", label: words.mapView } }),
      },
    };
    const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 390, 844));
    clear = drawn.clear;
    const armies = drawn.surface.querySelector(`[aria-label="${words.armies}"]`);
    expect(drawn.surface.querySelector(`[aria-label="${words.mapView}"]`)).not.toBeNull();
    expect(armies?.querySelectorAll("button")).toHaveLength(1);
    expect([...(armies?.querySelectorAll("[data-poison] *") ?? [])].map((part) => part.textContent)).toContain(
      words.deep.poisonTokenShort(300, "min"),
    );
  });
});

it.each([
  [360, 590],
  [360, 740],
  [390, 844],
])("replaces the army dock with the open Realm card on a phone (%ix%i)", (width, height) => {
  const phone: FrameView = {
    ...desktop,
    form: "phone",
    partIn: () => null,
    groups: {
      ...EMPTY,
      stock: () => ({ ...standing("stock", 48), width: 170 }),
      places: () => standing("places", 62),
      armies: () => standing("armies", 90),
      realmCard: ({ room }) => standing("card", room),
    },
  };
  const drawn = drawPart(look, frameScreen(look, phone, width, height));
  clear = drawn.clear;
  const box = (label: string) => stoodAt(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!);
  expect(box("card").top).toBeGreaterThanOrEqual(box("stock").foot);
  expect(drawn.surface.querySelector('section[aria-label="armies"]')).toBeNull();
  expect(box("card").foot).toBeLessThanOrEqual(box("places").top);
  expect(box("card").foot - box("card").top).toBeGreaterThan(height / 2);
});

it.each([
  ["phone", 360, 590],
  ["phone", 360, 740],
  ["phone", 390, 844],
  ["sideways", 844, 390],
] as const)("replaces the hand with the order without covering the next tap (%s %ix%i)", (form, width, height) => {
  const phoneLook = hudLook("frontier", true);
  const drain = drainOf(300);
  const poisoned = { ...army(1), drain };
  const phone: FrameView = {
    ...desktop,
    form,
    partIn: () => null,
    groups: {
      ...EMPTY,
      places: () => standing("places", 62),
      armies: (space) => armyRow(phoneLook, [poisoned], space.width),
      tray: () => standing("order", 60),
    },
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, phone, width, height));
  clear = drawn.clear;
  const order = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="order"]')!);
  expect(drawn.surface.querySelector(`[aria-label="${words.armies}"]`)).toBeNull();
  expect(order.foot - order.top).toBe(60);
  if (form === "phone") expect(order.top).toBe(height - 62 - 6 - 60);
});

describe("the Veil boss on the frame", () => {
  const phoneView: FrameView = {
    ...desktop,
    form: "phone",
    partIn: () => null,
    groups: {
      ...desktop.groups,
      switch: null,
      armies: ({ width }) => armyRow(phoneLook, [1, 2, 3, 4, 5, 6].map(army), width),
      power: () => standing("power", 46),
    },
  };
  const drawnAt = (view: FrameView, width: number, height: number) => {
    const drawn = drawPart(look, frameScreen(look, view, width, height));
    clear = drawn.clear;
    return (label: string) => drawn.surface.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  };

  it("puts the beaten boss's power right above the armies", () => {
    const named = drawnAt(phoneView, 390, 844);
    const powerFoot = pageTop(named("power")) + 46;
    expect(powerFoot).toBeLessThanOrEqual(pageTop(named(words.armies)));
  });

  it("puts the beaten boss's power above the minimap and map controls on a computer", () => {
    const named = drawnAt(
      { ...desktop, groups: { ...desktop.groups, power: () => standing("power", 46) } },
      1_440,
      900,
    );
    const top = pageTop(named("power"));
    expect(pageTop(named(words.hud.minimap)) + MINIMAP_HEIGHT).toBeLessThanOrEqual(pageTop(named(PLATE)));
    expect(top + 46).toBeLessThanOrEqual(pageTop(named(words.hud.minimap)));
  });
});

it("keeps only the closed chat's own height from the card over it", () => {
  const heightOf = (chatHeight: number | null) => {
    const partIn: FrameView["partIn"] = (name) => {
      if (name === "sheet") return { build: (space) => standing("card", space.height) };
      if (name === "chat" && chatHeight !== null) return { build: () => standing("chat", chatHeight) };
      return null;
    };
    const drawn = drawPart(look, frameScreen(look, { ...desktop, partIn }, 1440, 900));
    const { foot, top } = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="card"]')!);
    drawn.clear();
    return foot - top;
  };
  expect(heightOf(null) - heightOf(40)).toBe(40 + 16);
});

describe("a group's one line in the table of seats", () => {
  const CORNERS = ["topLeft", "top", "topRight", "bottomLeft", "bottom", "bottomRight"] as const;
  const GROUPS = Object.keys(HUD_SEATS) as HudGroup[];
  const PAGES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } } as const;
  const SIDE = { phone: "phone", desktop: "computer" } as const;

  const everythingOn = (form: keyof typeof PAGES): FrameView => {
    const mark = (label: string) => column([], { width: 40, height: 30, element: { tag: "section", label } });
    const groups = Object.fromEntries(Object.keys(EMPTY).map((name) => [name, () => mark(name)]));
    const parts = {
      lesson: "lesson",
      notice: "notice",
      minimap: "minimap",
      chat: "chat",
    } as const;
    return {
      ...desktop,
      form,
      partIn: (name) => (name in parts ? { build: () => mark(parts[name as keyof typeof parts]) } : null),
      groups: { ...(groups as unknown as FrameGroups), realmCard: null, menu: null },
    };
  };

  const seatedAs = (form: keyof typeof PAGES, group: HudGroup, seat: HudSeat): HudSeats => ({
    ...HUD_SEATS,
    [group]: { ...HUD_SEATS[group], [SIDE[form]]: seat },
  });

  const placeOf = (view: FrameView, group: HudGroup, seats?: HudSeats) => {
    const { width, height } = PAGES[view.form as keyof typeof PAGES];
    const drawn = drawPart(look, frameScreen(look, view, width, height, seats));
    const part = drawn.surface.querySelector<HTMLElement>(`section[aria-label="${group}"]`);
    const box = part && stoodAt(part);
    drawn.clear();
    if (!box) return null;
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.foot).toBeLessThanOrEqual(height);
    return { across: (box.left + box.right) / 2 / width, down: (box.top + box.foot) / 2 / height };
  };

  const standsAt = (at: HudCorner, { across, down }: { across: number; down: number }): boolean => {
    const rightEdge = at.startsWith("top") ? down < 0.5 : down > 0.5;
    if (at.endsWith("Left")) return rightEdge && across < 0.5;
    return rightEdge && (at.endsWith("Right") ? across > 0.5 : true);
  };

  describe.each(["phone", "desktop"] as const)("on a %s", (form) => {
    const movable = GROUPS.filter((group) => !["sheet", "realmCard", "today", "menu"].includes(group));

    it.each(movable.flatMap((group) => CORNERS.map((at) => [group, at] as const)))("moves %s to %s", (group, at) => {
      const all = everythingOn(form);
      const view = group === "armies" ? { ...all, groups: { ...all.groups, tray: null } } : all;
      const place = placeOf(view, group, seatedAs(form, group, { at, line: 1, when: "always" }));
      expect(place && standsAt(at, place)).toBe(true);
    });

    it("keeps left before middle before right where three groups share a line", () => {
      const line = form === "phone" ? 1 : 0;
      const seats: HudSeats = {
        ...HUD_SEATS,
        ...seatedAs(form, "clock", { at: "top", line, when: "always" }),
        stock: { ...HUD_SEATS.stock, [SIDE[form]]: { at: "topRight", line, when: "always" } },
        watching: { ...HUD_SEATS.watching, [SIDE[form]]: { at: "topLeft", line, when: "always" } },
      };
      const across = (["watching", "clock", "stock"] as const).map(
        (group) => placeOf(everythingOn(form), group, seats)!.across,
      );
      expect(across).toEqual(across.toSorted((one, other) => one - other));
      expect(new Set(across).size).toBe(3);
    });

    it("shows it only while something is picked, or an army, when its line says so", () => {
      const shown = (when: HudSeat["when"]) =>
        (["nothing", "place", "army"] as const).filter(
          (picked) =>
            placeOf(
              { ...everythingOn(form), picked },
              "stock",
              seatedAs(form, "stock", { at: "topLeft", line: 0, when }),
            ) !== null,
        );
      expect(shown("always")).toEqual(["nothing", "place", "army"]);
      expect(shown("picked")).toEqual(["place", "army"]);
      expect(shown("armyPicked")).toEqual(["army"]);
      expect(shown("noArmyPicked")).toEqual(["nothing", "place"]);
    });
  });

  it.each(["menu", "realmCard", "sheet", "today"] as const)("returns the phone dock after closing %s", (key) => {
    const base: FrameView = {
      ...desktop,
      form: "phone",
      groups: { ...EMPTY, armies: () => standing("armies", 90) },
      partIn: () => null,
    };
    const open: FrameView = {
      ...base,
      groups: { ...base.groups, [key]: () => standing(key, 150) },
      partIn: (name) =>
        name === (key === "today" ? "underBar" : "sheet") && (key === "sheet" || key === "today")
          ? { build: () => standing(key, 150) }
          : null,
    };
    expect(placeOf(open, key)).not.toBeNull();
    expect(placeOf(open, "armies")).toBeNull();
    expect(placeOf(base, "armies")).not.toBeNull();
  });

  it("hides what stands between an open sheet and the edge, and keeps the bar at the edge and the notice", () => {
    const view: FrameView = {
      ...everythingOn("phone"),
      partIn: (name) =>
        name === "sheet" ? { build: () => standing("sheet", 300) } : everythingOn("phone").partIn(name),
    };
    expect(placeOf(view, "sheet")).not.toBeNull();
    expect(placeOf(view, "visit")).toBeNull();
    expect(placeOf(view, "places")).not.toBeNull();
    expect(placeOf(view, "armies")).toBeNull();
    expect(placeOf(view, "notice")).not.toBeNull();
    expect(placeOf(view, "stock")).not.toBeNull();
  });
});

it.each([740, 832])("keeps the order above the keyboard and leaves map space on a %i phone", (height) => {
  const keyboard = 336;
  const view: FrameView = {
    ...desktop,
    form: "phone",
    keyboard,
    groups: { ...EMPTY, armies: () => standing("slots", 90) },
    partIn: (name) => (name === "sheet" ? { build: (space) => standing("order", space.height) } : null),
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 360, height));
  clear = drawn.clear;
  const order = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="order"]')!);
  expect(order.top).toBe(parseFloat(HUD_LAYOUT["keyboard-min-map"]));
  expect(order.foot).toBe(height - keyboard);
  expect(drawn.surface.querySelector('section[aria-label="slots"]')).toBeNull();
});

it.each([
  ["phone", 360, 740],
  ["phone", 390, 844],
] as const)("keeps a tray-sized forecast below the centre of a %s at %i by %i", (form, width, height) => {
  const view: FrameView = {
    ...desktop,
    form,
    groups: { ...EMPTY, places: () => standing("places", 70) },
    partIn: (name) => {
      if (name === "lesson") return { build: () => standing("lesson", 60) };
      return name === "sheet" ? { size: "tray", build: (space) => standing("forecast", space.height) } : null;
    },
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, width, height));
  clear = drawn.clear;
  const card = stoodAt(drawn.surface.querySelector<HTMLElement>('section[aria-label="forecast"]')!);
  expect(card.top).toBeGreaterThan(height / 2);
  expect(drawn.surface.querySelector('section[aria-label="lesson"]')).toBeNull();
  expect(card.foot - card.top).toBeLessThanOrEqual(Math.round(height * 0.35) + 6);
  expect(card.foot - card.top).toBeGreaterThan(240);
});

it("leaves at least a quarter of a short phone for the map and returns the lesson when the sheet closes", () => {
  const height = 591;
  const draw = (open: boolean) => {
    const heights: number[] = [];
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: (name) => {
        if (name === "lesson") return { build: () => standing("lesson", 150) };
        if (name === "sheet" && open)
          return {
            build: (space) => {
              heights.push(space.height);
              return standing("card", space.height);
            },
          };
        return null;
      },
      groups: {
        ...EMPTY,
        stock: () => standing("bar", 68),
        places: () => standing("places", 70),
        armies: () => standing("slots", 90),
      },
    };
    const drawn = drawPart(look, frameScreen(look, view, 360, height));
    const named = (label: string) => drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
    const lesson = !!named("lesson");
    const card = named("card");
    const space = card && pageTop(card) - stoodAt(named("bar")!).foot;
    drawn.clear();
    expect(heights).toEqual(card ? [stoodAt(card).foot - pageTop(card)] : []);
    return { lesson, space };
  };
  const opened = draw(true);
  expect(opened.lesson).toBe(false);
  expect(opened.space).toBeGreaterThanOrEqual(Math.ceil((height * HUD_MAP_LEAST_SHARE) / 100));
  expect(draw(false)).toEqual({ lesson: true, space: null });
});

it.each([591, 646, 844])("keeps a tall mobile page clear of the bar at %i high", (height) => {
  const view: FrameView = {
    ...desktop,
    form: "phone",
    partIn: (name) => {
      if (name === "lesson") return { build: () => standing("strip", 240) };
      return name === "page" ? { size: "tall", build: (space) => standing("tall", space.height) } : null;
    },
    groups: { ...EMPTY, stock: () => standing("bar", 98), places: () => standing("places", 70) },
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 360, height));
  clear = drawn.clear;
  expect(drawn.surface.querySelector('[aria-label="strip"]')).toBeNull();
  const box = (label: string) => stoodAt(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!);
  expect(box("tall").top).toBeGreaterThan(box("bar").foot);
  expect(box("tall").foot).toBe(box("places").top - 6);
});

it.each(["layers", "window", "map"])("shows the phone lesson only on the uncovered map (%s)", (open) => {
  const view: FrameView = {
    ...desktop,
    form: "phone",
    coveredByWeb: open === "window",
    layers: open === "layers" ? { middle: 160, draw: (width) => ({ ...standing(words.mapView, 240), width }) } : null,
    partIn: (name) => (name === "lesson" ? { build: () => standing("strip", 160) } : null),
  };
  const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 360, 591));
  clear = drawn.clear;
  expect(Boolean(drawn.surface.querySelector('[aria-label="strip"]'))).toBe(open === "map");
});

it.each([
  [900, 420],
  [900, 700],
  [720, 700],
])("keeps chat clear under the open card, down to the page's edge (%i high, a card asking %i)", (height, asked) => {
  const drawn = drawPart(
    look,
    frameScreen(
      look,
      {
        ...desktop,
        partIn: (name) => {
          if (name === "sheet") return { build: (space) => standing("card", Math.min(asked, space.height)) };
          if (name === "chat")
            return { build: (space) => ({ ...standing("chat", Math.min(300, space.height)), width: space.width }) };
          return null;
        },
      },
      1440,
      height,
    ),
  );
  clear = drawn.clear;
  const edges = (label: string) => {
    const part = drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!;
    const top = pageTop(part);
    return {
      top,
      foot: top + parseFloat(part.style.height),
      left: pageLeft(part),
      width: parseFloat(part.style.width),
    };
  };
  const [card, chat] = ["card", "chat"].map(edges);
  const floor = height - 16;
  expect(card!.foot - card!.top).toBe(Math.min(asked, floor - 100 - 260 - 16));
  expect(chat!.top).toBeGreaterThan(card!.foot);
  expect(chat!.foot - chat!.top).toBeGreaterThanOrEqual(260);
  expect(chat!.foot).toBe(floor);
  expect([chat!.left, chat!.width]).toEqual([card!.left, card!.width]);
});

it.each(["primary", "secondary", "danger"] as const)(
  "holds the %s action outside a long list on a 360 by 591 phone",
  (kind) => {
    const press = vi.fn();
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: (name) =>
        name === "sheet"
          ? {
              build: ({ width, height, look }) => {
                const kit = kitOf(look);
                return kit.frame({
                  title: words.spire.leadsTo(layerName(3)),
                  width,
                  maxHeight: height,
                  body: [
                    column([
                      standing("list", 1200),
                      row([kit.button(words.cancel, vi.fn(), { inline: true })]),
                      row([standing("fact", 40), kit.button(words.build, vi.fn())]),
                      row([kit.button(words.move, press, { kind })]),
                    ]),
                  ],
                });
              },
            }
          : null,
      groups: {
        ...EMPTY,
        stock: () => standing("bar", 68),
        places: () => standing("places", 70),
        armies: () => standing("slots", 90),
      },
    };
    const drawn = drawPart(phoneLook, frameScreen(phoneLook, view, 360, 591));
    try {
      const sheet = drawn.surface.querySelector<HTMLElement>("[data-kit-sheet]")!;
      const [choice, remedy, button] = Array.from(sheet.querySelectorAll("button"));
      expect(stoodAt(choice!).top).toBeGreaterThan(stoodAt(sheet).foot);
      expect(stoodAt(remedy!).top).toBeGreaterThan(stoodAt(sheet).foot);
      if (!button) throw new Error("Missing fixed action");
      const box = stoodAt(button);
      const bounds = stoodAt(sheet);
      const list = stoodAt(sheet.querySelector<HTMLElement>('[aria-label="list"]')!);
      expect(list.top).toBeGreaterThanOrEqual(bounds.top);
      expect(list.foot).toBeGreaterThan(bounds.foot);
      expect(box.top).toBeGreaterThan(list.top);
      expect(box.foot).toBeLessThanOrEqual(bounds.foot);
      expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      expect(box.right).toBeLessThanOrEqual(bounds.right);
      expect(box.foot).toBeGreaterThan(box.top);
      button.click();
      expect(press).toHaveBeenCalledOnce();
    } finally {
      drawn.clear();
    }
  },
);

it("pans the map during a chat update without rebuilding the frame", async () => {
  screen(true);
  const page = document.createElement("div");
  document.body.append(page);
  const leave = gameLayers.standIn(page);
  gameLayers.resize({ width: 1440, height: 900 });
  const root = createRoot(document.createElement("div"));
  const roll = new FigureRoll(() => true);
  const draw = vi.fn(() => ({ ...desktop, groups: EMPTY }));
  const Frame = () => {
    useFrame(look, draw, roll, false);
    useFramePart("minimap", {
      build: () =>
        column([standing("pan" + readCameraView()?.target.x, 24)], {
          key: "minimap",
          width: 240,
          height: 240,
          element: { tag: "section" },
        }),
    });
    return null;
  };
  const Chat = ({ line }: { line: string }) => {
    useFramePart("chat", { build: () => standing(line, 40) });
    return null;
  };
  const frame = createElement(Frame, { key: "frame" });
  const show = async (line: string) =>
    act(async () => root.render([frame, createElement(Chat, { line, key: "chat" })]));
  try {
    await show("one");
    gameLayers.advance(0);
    drawInterfaceFrame();
    expect(page.querySelector('[aria-label="one"]')).not.toBeNull();
    draw.mockClear();
    publishCameraView({ x: 1, z: 0 }, 10);
    gameLayers.advance(0);
    drawInterfaceFrame();
    expect(page.querySelector('[aria-label="pan1"]')).not.toBeNull();
    await show("two");
    publishCameraView({ x: 2, z: 0 }, 20);
    gameLayers.advance(0);
    drawInterfaceFrame();
    expect(page.querySelector('[aria-label="two"]')).not.toBeNull();
    expect(page.querySelector('[aria-label="pan2"]')).not.toBeNull();
    expect(draw.mock.calls).toEqual([]);
  } finally {
    act(() => root.unmount());
    leave();
    page.remove();
    forgetCameraView();
    vi.unstubAllGlobals();
  }
});

it.each([
  ["desktop", 1440, 900, 420, 16],
  ["desktop", 1280, 720, 420, 16],
  ["tablet", 820, 1100, 384, 8],
  ["phone", 390, 844, 374, 8],
  ["phone", 360, 591, 344, 8],
] as const)("docks one titled sheet on %s at %i by %i", (form, width, height, rail, edge) => {
  const style = form === "phone" ? phoneLook : look;
  const close = vi.fn();
  const view: FrameView = {
    ...desktop,
    form,
    safe: { left: edge, right: edge, top: edge, bottom: edge },
    groups: { ...EMPTY, places: () => standing(words.menu, form === "phone" ? 64 : 150) },
    partIn: (name) =>
      name === "page"
        ? {
            size: "tall",
            build: (space) =>
              kitOf(space.look).frame({
                title: words.research,
                closing: { label: words.close, close },
                width: space.width,
                maxHeight: space.height,
                body: [standing(words.build, 80)],
              }),
          }
        : null,
  };
  const drawn = drawPart(style, frameScreen(style, view, width, height));
  clear = drawn.clear;
  const sheet = drawn.surface.querySelector<HTMLElement>("[data-kit-sheet]")!;
  const bounds = stoodAt(sheet);
  expect([bounds.right - bounds.left, width - bounds.right]).toEqual([rail, edge]);
  if (form === "desktop") expect(bounds.top).toBe(100);
  if (form === "tablet") expect(bounds.top).toBeGreaterThan(150);
  expect(sheet.querySelector("h2")?.textContent).toBe(words.research);
  sheet.querySelector("button")!.click();
  expect(close).toHaveBeenCalledOnce();
});
