import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { hudLook } from "@/three/ui/hud-look";
import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column, row } from "@/three/ui/ui-node";
import { ARMY_FACES, armyFaceMeaning } from "@/ui/design-system/army-face";
import { words } from "@/ui/design-system/kit/words";
import { layerName } from "@bibliothecadao/types";
import { describe, afterEach, beforeAll, expect, it } from "vitest";

import { dayClock } from "../hud/day-clock";
import { armyFiguresRise, armyLine, armyRow } from "./army-slots";
import type { ArmyView, OpenSlotView, SlotView } from "./army-view";
import { type FrameGroups, frameScreen, type FrameView } from "./frame-screen";
import { footBar, type PlaceSwitchView, type PlaceView } from "./places";
import { dayPlate, menuButton, phoneStock, type QuestView } from "./top-bar";
import { HUD_SEATS, type HudCorner, type HudGroup, type HudSeat, type HudSeats } from "./hud-seats";

const look = hudLook("frontier", false);
const BOONS = "boons";
const BOONS_HEIGHT = 32;
const MINIMAP_HEIGHT = 304;
const LEAST_ARMY_WIDTH = 56;

const army = (id: number): ArmyView => ({
  kind: "army",
  id,
  label: `${id},000`,
  number: id,
  icon: undefined,
  stamina: undefined,
  troops: `${id},000`,
  side: "own",
  selected: false,
  oathWaiting: false,
  pick: () => {},
});

const standing = (label: string, height: number) => column([], { height, element: { tag: "section", label } });

const SWITCHER: PlaceSwitchView = {
  realm: { icon: "realm", current: false, open: () => {} },
  layer: { icon: "map", label: words.world, current: true, open: false, single: true, press: () => {} },
};
const PLACES = (["research", "season", "shop", "chat"] as const).map(
  (key): PlaceView => ({
    key,
    label: key,
    spoken: key,
    icon: key === "season" ? "crown" : key,
    current: false,
    press: () => {},
  }),
);

const EMPTY: FrameGroups = {
  stock: null,
  clock: null,
  menu: null,
  boons: null,
  quest: null,
  visitors: null,
  places: null,
  boss: null,
  watching: null,
  armies: null,
  tray: null,
  power: null,
  visit: null,
  realmCard: null,
};

const desktop: FrameView = {
  form: "desktop",
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  noticeFoot: 0,
  partIn: (name) => (name === "minimap" ? { build: () => standing(words.hud.minimap, MINIMAP_HEIGHT) } : null),
  coveredByWeb: false,
  picked: "nothing",
  armiesRise: armyFiguresRise(look, []),
  groups: {
    ...EMPTY,
    boons: () => standing(BOONS, BOONS_HEIGHT),
    armies: ({ width }) =>
      footBar(
        look,
        {
          places: PLACES,
          switcher: SWITCHER,
          armies: (room) => armyRow(look, [1, 2, 3, 4, 5, 6].map(army), room),
        },
        width,
      ),
  },
  menuPage: null,
  layers: null,
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const pageTop = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.top || "0") + pageTop(element.parentElement) : 0;

const pageLeft = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.left || "0") + pageLeft(element.parentElement) : 0;

const HEAD_HALF = 0.17;

const boxOf = (part: HTMLElement) => {
  const [left, top] = [pageLeft(part), pageTop(part)];
  return { left, top, right: left + parseFloat(part.style.width), foot: top + parseFloat(part.style.height) };
};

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
  const foot = boxOf(drawn.surface.querySelector<HTMLElement>(`[aria-label="${words.hud.places}"]`)!);
  const map = boxOf(minimap);
  expect(foot.left >= map.right || foot.top >= map.foot).toBe(true);
  expect(foot.left).toBeGreaterThanOrEqual(0);
  expect(boxOf(armies).foot).toBeLessThanOrEqual(height);
  expect(boxOf(minimap).foot).toBeLessThanOrEqual(height);
});

const openSlot = (id: number): OpenSlotView => ({
  kind: "open",
  key: `slot-${id}`,
  tip: words.startsOn(`Army ${id}`, "7/150", false),
  stamina: { current: 7, max: 150, perExplore: 30 },
  oaths: [],
  keptOaths: 0,
  lit: false,
  deploy: () => {},
});

it.each([
  ["armies", 344, army],
  ["armies", 374, army],
  ["open slots", 344, openSlot],
  ["open slots", 374, openSlot],
])(
  "stands six %s in the middle of a phone's strip, each stamina bar inside it (%i)",
  (_kind, width, slotOf: (id: number) => SlotView) => {
    const strip = armyLine(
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
    for (const token of nonEmpty(tokens))
      for (const part of nonEmpty(flat(token)))
        expect([part.x >= token.x - 0.5, part.x + part.width <= token.x + token.width + 0.5]).toEqual([true, true]);
  },
);

describe("the top row of a computer", () => {
  const crownAt = (width: number, marks: number) => {
    const wide = { name: 200, none: 100 };
    const view: FrameView = {
      ...desktop,
      groups: {
        ...desktop.groups,
        quest: ({ brief: { quest } }) =>
          column([], { width: wide[quest], height: 40, element: { tag: "section", label: quest } }),
        visitors: () =>
          Array.from({ length: marks }, () =>
            column([], { width: 32, height: 32, element: { tag: "section", attributes: { "data-mark": "" } } }),
          ),
        places: () => column([], { width: 400, height: 40, element: { tag: "section", label: words.hud.places } }),
      },
    };
    const drawn = drawPart(look, frameScreen(look, view, width, 900));
    clear = drawn.clear;
    const right = Math.max(
      ...[...drawn.surface.querySelectorAll<HTMLElement>("[data-mark]")].map((mark) => pageLeft(mark) + 32),
    );
    const placesLeft = pageLeft(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${words.hud.places}"]`));
    const quest = (["name", "none"] as const).find((form) =>
      drawn.surface.querySelector(`section[aria-label="${form}"]`),
    );
    return { quest, clearOfThePlaces: right <= placesLeft };
  };

  it("shortens the quest's words before a mark of the day slides under the places", () => {
    expect(crownAt(900, 4)).toEqual({ quest: "name", clearOfThePlaces: true });
    expect(crownAt(780, 4)).toEqual({ quest: "none", clearOfThePlaces: true });
  });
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
    expect([lessonTopUnder(0), lessonTopUnder(130), lessonTopUnder(0)]).toEqual([60, 138, 60]);
  });
});

it("keeps the stores, the day and Menu whole at the top of a phone held sideways", () => {
  const [width, height] = [844, 390];
  const phoneLook = hudLook("frontier", true);
  const clock = dayClock(
    { dayUnitSeconds: 14_400, seed: 1n, startMainAt: 0, scheduledEndAt: 6_048_000, endAt: 6_048_000 },
    3_600,
  );
  const stores = (["essence", "labor", "wheat"] as const).map((kind) => ({
    kind,
    icon: kind,
    value: "143K",
    line: kind,
    tone: "calm" as const,
    flyTarget: kind,
  }));
  const bar = { sealed: false, realmOpen: false, realmName: "Temtinos", openRealm: () => {}, stores };
  const view: FrameView = {
    ...desktop,
    form: "sideways",
    partIn: () => null,
    groups: {
      ...EMPTY,
      stock: (space) => phoneStock(phoneLook, bar, space.width),
      clock: () => dayPlate(phoneLook, { clock, giftWaits: false, open: false, press: () => {} }, null),
      menu: () => menuButton(phoneLook, { open: false, press: () => {} }),
    },
  };
  const drawn = drawPart(phoneLook, row([frameScreen(phoneLook, view, width, height)]));
  clear = drawn.clear;
  const plates = [...drawn.surface.querySelectorAll<HTMLElement>("button")].map(boxOf);
  expect(plates).toHaveLength(3);
  expect(Math.min(...plates.map(({ left }) => left))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...plates.map(({ right }) => right))).toBeLessThanOrEqual(width);
});

it.each([
  [0, 2],
  [15, 20],
])("keeps the day's quest at %i of %i whole between the sun's plate and Menu's on the narrowest phone", (done, of) => {
  const phoneLook = hudLook("frontier", true);
  const count = { shown: words.dayBanner.fraction(done, of), spoken: `${done} of ${of}` };
  const quest: QuestView = {
    icon: "hourglass",
    label: count.spoken,
    open: false,
    standing: "running",
    color: phoneLook.tone.rim,
    running: true,
    waits: false,
    ringShare: 0,
    barShare: 0,
    badge: { value: count.shown },
    count,
    press: () => {},
  };
  const clock = dayClock(
    { dayUnitSeconds: 14_400, seed: 1n, startMainAt: 0, scheduledEndAt: 6_048_000, endAt: 6_048_000 },
    3_600,
  );
  const view: FrameView = {
    ...desktop,
    form: "phone",
    safe: { top: 8, right: 8, bottom: 8, left: 8 },
    partIn: () => null,
    groups: {
      ...EMPTY,
      clock: () => dayPlate(phoneLook, { clock, giftWaits: false, open: false, press: () => {} }, quest),
      menu: () => menuButton(phoneLook, { open: false, press: () => {} }),
    },
  };
  const drawn = drawPart(phoneLook, row([frameScreen(phoneLook, view, 360, 740)]));
  clear = drawn.clear;
  const boxNamed = (name: string) => boxOf(drawn.surface.querySelector<HTMLElement>(`[aria-label="${name}"]`)!);
  const pill = boxNamed(count.spoken);
  const [sun, menu] = [boxNamed(words.todayWord), boxNamed(words.menu)];
  expect(sun.right).toBeLessThanOrEqual(menu.left);
  expect(pill.left).toBeGreaterThanOrEqual(sun.left);
  expect(pill.right).toBeLessThan(menu.left);
  expect(pill.top).toBeGreaterThanOrEqual(0);
  expect(pill.right - pill.left).toBeGreaterThan(0);
});

describe("the phone's armies", () => {
  it("name the layer an army stands in, and an army that is only watched", () => {
    const phoneLook = hudLook("frontier", true);
    const knights = armyFaceMeaning(ARMY_FACES[0]!);
    const inTheVeil: ArmyView = { ...army(1), icon: knights, ethereal: 1 };
    const watched: ArmyView = { ...army(2), selected: true, pick: undefined };
    const drawn = drawPart(phoneLook, armyRow(phoneLook, [inTheVeil, { ...army(3), icon: knights }, watched], 360));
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
    const drawn = drawPart(phoneLook, armyRow(phoneLook, [...armies, open, sent], 360));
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
    [344, 1],
    [344, 4],
    [344, 5],
    [344, 6],
    [374, 5],
    [374, 6],
  ])("tells each army's poison on the page and off every head, on a row %i wide with %i armies", (width, count) => {
    const phoneLook = hudLook("frontier", true);
    const drain = { line: words.deep.poisonPanel(2_000, "1m", "4m"), figure: words.deep.poisonToken(2_000) };
    const armies = Array.from({ length: count }, (_, at) => ({
      ...army(at + 1),
      drain,
      icon: armyFaceMeaning(ARMY_FACES[0]!),
    }));
    const drawn = drawPart(phoneLook, armyRow(phoneLook, armies, width));
    clear = drawn.clear;
    const plates = [...drawn.surface.querySelectorAll<HTMLElement>("[data-poison]")].map(boxOf);
    const heads = [...drawn.surface.querySelectorAll<HTMLElement>("[data-stands-out]:not([data-poison])")]
      .map(boxOf)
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
    }
  });

  it("stay on the page under the open list of layers, each with the whole figure its poison costs it", () => {
    const phoneLook = hudLook("frontier", true);
    const poisoned: ArmyView = {
      ...army(1),
      drain: {
        line: words.deep.poisonPanel(300, "1m", "4m"),
        figure: words.deep.poisonToken(300),
      },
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
      words.deep.poisonToken(300),
    );
  });
});

it.each([
  [360, 590],
  [360, 740],
  [390, 844],
])("ends a card opened from a phone's top above the armies, however much it holds (%ix%i)", (width, height) => {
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
  const box = (label: string) => boxOf(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!);
  expect(box("card").top).toBeGreaterThanOrEqual(box("stock").foot);
  expect(box("card").foot).toBeLessThanOrEqual(box("armies").top);
  expect(box("card").foot - box("card").top).toBeGreaterThan(height / 2);
});

it.each([
  ["phone", 360, 590],
  ["phone", 360, 740],
  ["phone", 390, 844],
  ["sideways", 844, 390],
] as const)(
  "stands the order over the head and the poison of every army, by one gap (%s %ix%i)",
  (form, width, height) => {
    const phoneLook = hudLook("frontier", true);
    const drain = { line: words.deep.poisonPanel(300, "1m", "4m"), figure: words.deep.poisonToken(300) };
    const poisoned = { ...army(1), drain, icon: armyFaceMeaning(ARMY_FACES[0]!) };
    const phone: FrameView = {
      ...desktop,
      form,
      partIn: () => null,
      armiesRise: armyFiguresRise(phoneLook, [poisoned]),
      groups: {
        ...EMPTY,
        places: () => standing("places", 62),
        armies: (space) => armyRow(phoneLook, [poisoned], space.width),
        tray: () => standing("order", 60),
      },
    };
    const drawn = drawPart(phoneLook, frameScreen(phoneLook, phone, width, height));
    clear = drawn.clear;
    const order = boxOf(drawn.surface.querySelector<HTMLElement>('section[aria-label="order"]')!);
    const tops = [...drawn.surface.querySelectorAll<HTMLElement>("[data-stands-out]")].map((each) => boxOf(each).top);
    expect(tops).toHaveLength(2);
    expect(Math.min(...tops) - order.foot).toBe(6);
  },
);

describe("the Veil boss on the frame", () => {
  const phoneView: FrameView = {
    ...desktop,
    form: "phone",
    partIn: () => null,
    groups: {
      ...desktop.groups,
      boons: null,
      armies: ({ width }) => armyRow(look, [1, 2, 3, 4, 5, 6].map(army), width),
      boss: ({ width }) => ({ ...standing("boss", 56), width }),
      power: () => standing("power", 46),
    },
  };
  const drawnAt = (view: FrameView, width: number, height: number) => {
    const drawn = drawPart(look, frameScreen(look, view, width, height));
    clear = drawn.clear;
    return (label: string) => drawn.surface.querySelector<HTMLElement>(`[aria-label="${label}"]`)!;
  };

  it("puts its bar at the top of a phone and the beaten boss's power right above the armies", () => {
    const named = drawnAt(phoneView, 390, 844);
    expect(pageTop(named("boss"))).toBeLessThan(844 / 3);
    const powerFoot = pageTop(named("power")) + 46;
    expect(powerFoot).toBeLessThanOrEqual(pageTop(named(words.armies)));
  });

  it("takes the boss's bar off a phone while an army or a place is picked", () => {
    expect(drawnAt(phoneView, 360, 590)("boss")).not.toBeNull();
    for (const picked of ["army", "place"] as const)
      expect(drawnAt({ ...phoneView, picked }, 360, 590)("boss")).toBeNull();
  });

  it("puts the beaten boss's power under the day's boons on a computer, clear of the minimap", () => {
    const named = drawnAt(
      { ...desktop, groups: { ...desktop.groups, power: () => standing("power", 46) } },
      1_440,
      900,
    );
    const top = pageTop(named("power"));
    expect(top).toBeGreaterThanOrEqual(pageTop(named(BOONS)) + BOONS_HEIGHT);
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
    const { foot, top } = boxOf(drawn.surface.querySelector<HTMLElement>('section[aria-label="card"]')!);
    drawn.clear();
    return foot - top;
  };
  expect(heightOf(null) - heightOf(40)).toBe(40 + 12);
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
      quest: "questCard",
      minimap: "minimap",
      chat: "chat",
    } as const;
    return {
      ...desktop,
      form,
      partIn: (name) => (name in parts ? { build: () => mark(parts[name as keyof typeof parts]) } : null),
      groups: { ...(groups as unknown as FrameGroups), realmCard: null },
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
    const box = part && boxOf(part);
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
    const movable = GROUPS.filter((group) => !["sheet", "realmCard", "today"].includes(group));

    it.each(movable.flatMap((group) => CORNERS.map((at) => [group, at] as const)))("moves %s to %s", (group, at) => {
      const place = placeOf(everythingOn(form), group, seatedAs(form, group, { at, line: 1, when: "always" }));
      expect(place && standsAt(at, place)).toBe(true);
    });

    it("keeps left before middle before right where three groups share a line", () => {
      const line = form === "phone" ? 1 : 0;
      const seats: HudSeats = {
        ...HUD_SEATS,
        ...seatedAs(form, "boss", { at: "top", line, when: "always" }),
        stock: { ...HUD_SEATS.stock, [SIDE[form]]: { at: "topRight", line, when: "always" } },
        watching: { ...HUD_SEATS.watching, [SIDE[form]]: { at: "topLeft", line, when: "always" } },
      };
      const across = (["watching", "boss", "stock"] as const).map(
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
      expect(shown("nothingPicked")).toEqual(["nothing"]);
      expect(shown("armyPicked")).toEqual(["army"]);
      expect(shown("noArmyPicked")).toEqual(["nothing", "place"]);
    });
  });

  it("hides what stands between an open sheet and the edge, and keeps the bar at the edge and the notice", () => {
    const view: FrameView = { ...everythingOn("phone"), menuPage: () => standing("sheet", 300) };
    expect(placeOf(view, "sheet")).not.toBeNull();
    expect(placeOf(view, "armies")).toBeNull();
    expect(placeOf(view, "visit")).toBeNull();
    expect(placeOf(view, "places")).not.toBeNull();
    expect(placeOf(view, "notice")).not.toBeNull();
    expect(placeOf(view, "stock")).not.toBeNull();
  });
});

it.each([
  [646, 60, "between"],
  [844, 60, "whole"],
  [646, 240, "over"],
])(
  "ends a phone's tall sheet under what stands at the top, down to a sheet's usual height (%i, %i)",
  (height, tall, how) => {
    const parts = {
      quest: () => standing("strip", tall),
      page: (space: { height: number }) => standing("tall", space.height),
    };
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: (name) => (name in parts ? { build: parts[name as keyof typeof parts], size: "tall" } : null),
      groups: { ...EMPTY, menu: () => standing("bar", 50), places: () => standing("places", 70) },
    };
    const drawn = drawPart(look, frameScreen(look, view, 360, height));
    clear = drawn.clear;
    const [strip, sheet, places] = ["strip", "tall", "places"].map((label) =>
      boxOf(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!),
    );
    const between = places!.top - 6 - (strip!.foot + 8);
    const asked = { between, whole: Math.round(height * 0.72), over: Math.round(height * 0.52) }[how as "between"];
    expect(sheet!.foot - sheet!.top).toBe(asked);
    expect(sheet!.foot).toBe(places!.top - 6);
  },
);

it.each([
  [900, 420],
  [900, 700],
  [720, 700],
])("keeps chat clear under the open card, down to the foot bar (%i high, a card asking %i)", (height, asked) => {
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
  const foot = drawn.surface.querySelector<HTMLElement>("[data-hud-foot]")!;
  const floor = pageTop(foot) - 12;
  expect(card!.foot - card!.top).toBe(Math.min(asked, floor - 84 - 260 - 12));
  expect(chat!.top).toBeGreaterThan(card!.foot);
  expect(chat!.foot - chat!.top).toBeGreaterThanOrEqual(260);
  expect(chat!.foot).toBe(floor);
  expect([chat!.left, chat!.width]).toEqual([1068, 360]);
});
