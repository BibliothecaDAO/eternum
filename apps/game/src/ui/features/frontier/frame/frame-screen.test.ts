import { drawPart } from "@/testing/drawn-part";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { describe, afterEach, beforeAll, expect, it } from "vitest";

import { armyTray, slotsCard, tokenRow } from "./army-slots";
import type { ArmyView } from "./army-view";
import { frameScreen, type FrameView } from "./frame-screen";

const look = hudLook("frontier", false);
const REALM_HEIGHT = 230;
const MINIMAP_HEIGHT = 304;

const army = (id: number): ArmyView => ({
  kind: "army",
  id,
  label: `${id},000`,
  number: id,
  icon: undefined,
  stamina: undefined,
  staminaText: "",
  troops: `${id},000`,
  selected: false,
  oathWaiting: false,
  pick: () => {},
});

const standing = (label: string, height: number) => column([], { height, element: { tag: "section", label } });

const desktop: FrameView = {
  form: "desktop",
  safe: { top: 0, right: 0, bottom: 0, left: 0 },
  keyboard: 0,
  noticeFoot: 0,
  partIn: (name) => (name === "minimap" ? { build: () => standing(words.hud.minimap, MINIMAP_HEIGHT) } : null),
  coveredByWeb: false,
  bar: () => null,
  float: [],
  realmCard: () => standing(words.realm, REALM_HEIGHT),
  boss: null,
  power: null,
  armies: (width, room) => slotsCard(look, { slots: [1, 2, 3, 4, 5, 6].map(army) }, width, room),
  tray: null,
  tabs: null,
  crown: null,
  places: null,
  menu: null,
  chips: [],
  watchingPanel: null,
  visit: null,
  layers: null,
};

beforeAll(giveTestPageAnInterfaceSurface);

let clear: (() => void) | undefined;
afterEach(() => clear?.());

const pageTop = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.top || "0") + pageTop(element.parentElement) : 0;

const pageLeft = (element: HTMLElement | null): number =>
  element?.style.position === "absolute" ? parseFloat(element.style.left || "0") + pageLeft(element.parentElement) : 0;

const armiesAndMinimapAt = (height: number) => {
  const drawn = drawPart(look, frameScreen(look, desktop, 1600, height));
  clear = drawn.clear;
  const named = (name: string) => drawn.surface.querySelector<HTMLElement>(`section[aria-label="${name}"]`)!;
  const armies = named(words.armySlot.title);
  return {
    armiesFoot: pageTop(armies) + parseFloat(armies.style.height),
    minimapTop: pageTop(named(words.hud.minimap)),
    armies: armies.querySelectorAll("button").length,
  };
};

it.each([900, 1080])("keeps the armies above the minimap on a page %i high, each still in the list", (height) => {
  const { armiesFoot, minimapTop, armies } = armiesAndMinimapAt(height);
  expect(minimapTop).toBeGreaterThan(0);
  expect(armiesFoot).toBeLessThan(minimapTop);
  expect(armies).toBe(6);
});

it.each([
  [667, 375],
  [844, 390],
])("stands the lesson over the open map of a phone held sideways, clear of the armies (%ix%i)", (width, height) => {
  const phone = hudLook("frontier", true);
  const drawn = drawPart(
    phone,
    frameScreen(
      phone,
      {
        ...desktop,
        form: "sideways",
        realmCard: null,
        partIn: (name) =>
          name === "lesson" ? { build: (space) => ({ ...standing("lesson", 200), width: space.width }) } : null,
        tabs: (rail) => ({ ...standing("tabs", height), width: rail }),
      },
      width,
      height,
    ),
  );
  clear = drawn.clear;
  const edges = (label: string) => {
    const part = drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!;
    return {
      left: pageLeft(part),
      right: pageLeft(part) + parseFloat(part.style.width),
      foot: pageTop(part) + parseFloat(part.style.height),
    };
  };
  expect(edges("lesson").left).toBeGreaterThanOrEqual(edges("tabs").right);
  expect(edges("lesson").right).toBeLessThanOrEqual(edges(words.armySlot.title).left);
  expect(edges("lesson").foot).toBe(height);
});

describe("the top row of a computer", () => {
  const crownAt = (width: number, marks: number) => {
    const wide = { all: 300, name: 200, none: 100 };
    const view: FrameView = {
      ...desktop,
      crown: ({ quest }) => [
        column([], { width: wide[quest], height: 40, element: { tag: "section", label: quest } }),
        ...Array.from({ length: marks }, () =>
          column([], { width: 32, height: 32, element: { tag: "section", attributes: { "data-mark": "" } } }),
        ),
      ],
      places: column([], { width: 400, height: 40, element: { tag: "section", label: words.hud.places } }),
    };
    const drawn = drawPart(look, frameScreen(look, view, width, 900));
    clear = drawn.clear;
    const right = Math.max(
      ...[...drawn.surface.querySelectorAll<HTMLElement>("[data-mark]")].map((mark) => pageLeft(mark) + 32),
    );
    const placesLeft = pageLeft(drawn.surface.querySelector<HTMLElement>(`section[aria-label="${words.hud.places}"]`));
    const quest = (["all", "name", "none"] as const).find((form) =>
      drawn.surface.querySelector(`section[aria-label="${form}"]`),
    );
    return { quest, clearOfThePlaces: right <= placesLeft };
  };

  it("shortens the quest's words before a mark of the day slides under the places", () => {
    expect(crownAt(1200, 1)).toEqual({ quest: "all", clearOfThePlaces: true });
    expect(crownAt(1200, 4)).toEqual({ quest: "name", clearOfThePlaces: true });
    expect(crownAt(1100, 4)).toEqual({ quest: "none", clearOfThePlaces: true });
  });
});

describe("the day's marks beside a phone's lesson", () => {
  it("stand two to a row, so five of them leave the lesson its width", () => {
    let lessonWidth = 0;
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: (name) =>
        name === "lesson"
          ? {
              build: ({ width }) => {
                lessonWidth = width;
                return column([], { width, height: 100 });
              },
            }
          : null,
      realmCard: null,
      float: Array.from({ length: 5 }, () =>
        column([], { width: 46, height: 46, element: { tag: "section", attributes: { "data-mark": "" } } }),
      ),
    };
    const drawn = drawPart(look, frameScreen(look, view, 360, 800));
    clear = drawn.clear;
    const marks = [...drawn.surface.querySelectorAll<HTMLElement>("[data-mark]")];
    const perRow = Map.groupBy(marks, pageTop);
    expect([...perRow.entries()].toSorted(([one], [other]) => one - other).map(([, row]) => row.length)).toEqual([
      2, 2, 1,
    ]);
    expect(lessonWidth).toBeGreaterThan(220);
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
          realmCard: null,
          armies: null,
          bar: () => standing("bar", 48),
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
    expect([lessonTopUnder(0), lessonTopUnder(130), lessonTopUnder(0)]).toEqual([64, 138, 64]);
  });
});

describe("the phone's armies", () => {
  it("stay on the page under the open list of layers, each with the whole figure its poison costs it", () => {
    const phoneLook = hudLook("frontier", true);
    const poisoned: ArmyView = {
      ...army(1),
      drain: {
        line: words.deep.poisonPanel(300, "1m", 4, "4m"),
        short: words.deep.poisonCompact(300, "1m", "4m"),
        figure: words.deep.poisonToken(300),
        share: 0.5,
      },
    };
    const view: FrameView = {
      ...desktop,
      form: "phone",
      partIn: () => null,
      realmCard: null,
      armies: (width) => tokenRow(phoneLook, [poisoned], width),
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

  it("names the whole tray after the picked army, its details and its Close inside", () => {
    const phoneLook = hudLook("frontier", true);
    let closed = 0;
    const view = { army: army(1), verbs: [], details: () => {}, close: () => (closed += 1) };
    const drawn = drawPart(phoneLook, armyTray(phoneLook, view, 374, 400));
    clear = drawn.clear;
    const tray = drawn.surface.querySelector<HTMLElement>(`[data-picked-army="${army(1).label}"]`);
    expect(tray?.querySelector(`button[aria-label="${words.pickedArmy.details(army(1).label)}"]`)).not.toBeNull();
    tray?.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)?.click();
    expect(closed).toBe(1);
  });
});

describe("the Veil boss on the frame", () => {
  const phoneView: FrameView = {
    ...desktop,
    form: "phone",
    realmCard: null,
    partIn: () => null,
    boss: (room) => ({ ...standing("boss", 56), width: room }),
    power: standing("power", 46),
  };
  const drawnAt = (view: FrameView, width: number, height: number) => {
    const drawn = drawPart(look, frameScreen(look, view, width, height));
    clear = drawn.clear;
    return (label: string) => drawn.surface.querySelector<HTMLElement>(`section[aria-label="${label}"]`)!;
  };

  it("puts its bar at the top of a phone and the beaten boss's power right above the armies", () => {
    const named = drawnAt(phoneView, 390, 844);
    expect(pageTop(named("boss"))).toBeLessThan(844 / 3);
    const powerFoot = pageTop(named("power")) + 46;
    expect(powerFoot).toBeLessThanOrEqual(pageTop(named(words.armySlot.title)));
  });

  it("keeps the power between the armies and the minimap on a computer, clear of both", () => {
    const named = drawnAt({ ...desktop, power: standing("power", 46) }, 1_440, 900);
    const armies = named(words.armySlot.title);
    const top = pageTop(named("power"));
    expect(top).toBeGreaterThanOrEqual(pageTop(armies) + parseFloat(armies.style.height));
    expect(top + 46).toBeLessThanOrEqual(pageTop(named(words.hud.minimap)));
  });
});

it.each([
  [900, 420],
  [900, 700],
  [720, 700],
])("keeps chat clear under the open card, and its strip under both (%i high, a card asking %i)", (height, asked) => {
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
          if (name === "chatStrip") return { build: () => standing("strip", 40) };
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
  const [card, chat, strip] = ["card", "chat", "strip"].map(edges);
  expect(card!.foot - card!.top).toBe(Math.min(asked, height - 72 - 72 - 260 - 12));
  expect(chat!.top).toBeGreaterThan(card!.foot);
  expect(chat!.foot - chat!.top).toBeGreaterThanOrEqual(260);
  expect(chat!.foot).toBe(height - 72);
  expect(chat!.foot).toBeLessThanOrEqual(strip!.top);
  expect(strip!.foot).toBeLessThanOrEqual(height);
  expect([chat!.left, chat!.width]).toEqual([strip!.left, strip!.width]);
});
