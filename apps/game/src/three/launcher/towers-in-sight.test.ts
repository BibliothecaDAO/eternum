import { aspectName, aspects } from "@bibliothecadao/types";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { placeMeasures } from "@/launcher/place-frame";
import type { SeasonFold } from "@/launcher/season/season-race-screen";
import { type SeasonRace, seasonScreen } from "@/launcher/season/season-screen";
import { TOWERS_FRAME } from "@/launcher/season/towers-frame";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { WAYS } from "@/testing/place-ways";
import { hudScaleFor } from "@/three/game-ui/hud-scale";
import { sizeWithin } from "@/three/ui/ui-layout";
import type { UiBox, UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";
import { type TowerSpan, towersInSight, type TowersRoom } from "./season-stand";

const FROM = { target: [0, 1.5, 0], distance: 34, tilt: 66, turn: 0, fov: 22 } as const;
const STEP = 2.8;
const HALF_FOOT = 1.3;
const HEIGHT = 7;
const HAIR = 1;
const SPANS = aspects.map(({ id: aspectId }, index): TowerSpan => {
  const x = (index - (aspects.length - 1) / 2) * STEP;
  return {
    aspectId,
    head: [x, HEIGHT, 0],
    left: [x - HALF_FOOT, 0, 0],
    right: [x + HALF_FOOT, 0, 0],
    foot: [x, 0, 1],
  };
});
const close = () => {};

const RACE: SeasonRace = {
  title: "Season 2",
  day: "",
  status: "",
  over: false,
  begins: false,
  outcome: null,
  cards: aspects.map(({ id: aspectId }, index) => ({
    aspectId,
    height: index * 1_000,
    finishHeight: 100_000,
    members: 10,
    own: false,
    altar: null,
    effects: [],
  })),
  board: 0,
  roster: { state: "loading" },
  result: null,
};

const AT_REST: Omit<Parameters<typeof seasonScreen>[0], "feetIn"> = {
  view: { state: "race", race: RACE, past: [] },
  pools: null,
  opened: null,
  isChatOpen: false,
  next: null,
  purse: null,
  ways: WAYS,
  hasLanded: true,
};
const DOORS = {
  chooseBoard: close,
  openBoard: close,
  toggle: close,
  openNext: close,
  joinFaction: null,
  backToCurrent: null,
};

const roomLeftBy = (
  opened: SeasonFold | null,
  screen: PlaceScreen,
  facts: Partial<Parameters<typeof seasonScreen>[0]> = {},
  joinFaction: (() => void) | null = null,
): TowersRoom => {
  const rooms: TowersRoom[] = [];
  seasonScreen(
    {
      ...AT_REST,
      feetIn: (room) => {
        rooms.push(room);
        return [];
      },
      opened,
      ...facts,
    },
    { ...DOORS, joinFaction },
    screen,
  );
  expect(rooms).toHaveLength(1);
  return rooms[0]!;
};

beforeAll(giveTestPageAnInterfaceSurface);

const SCREENS = [
  [360, 640],
  [390, 844],
  [1280, 680],
  [1366, 768],
  [1440, 900],
  [2560, 1080],
] as const;

const PRIZES = [
  { name: "glory", lords: 10n ** 21n, share: null },
  { name: "progress", lords: 10n ** 21n, share: null },
] as const;
const PAST = [{ key: "1", title: "Season 1", winner: null, open: close }];

it.each(SCREENS.flatMap(([width, height]) => ([null, "board"] as const).map((opened) => ({ width, height, opened }))))(
  "leaves the towers one same room before and after the season is read at $width by $height, with $opened open",
  ({ width, height, opened }) => {
    const screen = { width, height, phone: width < 600 };
    const begins = { ...RACE, begins: true, cards: RACE.cards.map((card) => ({ ...card, height: 0 })) };
    const unread = roomLeftBy(opened, screen, { view: { state: "loading" } });
    const later = [
      roomLeftBy(opened, screen, { view: { state: "failed", line: "", retry: close } }),
      roomLeftBy(opened, screen),
      roomLeftBy(opened, screen, { view: { state: "race", race: begins, past: PAST }, pools: PRIZES }, close),
      roomLeftBy(opened, screen, { view: { state: "race", race: { ...RACE, cards: [] }, past: PAST } }),
    ];
    expect(later).toEqual(later.map(() => unread));
  },
);

const longestName = aspects.map(({ id }) => aspectName(id)).toSorted((one, other) => other.length - one.length)[0]!;
const boxIn = (node: UiNode, isIt: (box: UiBox) => boolean): UiBox | null => {
  if (!("children" in node)) return null;
  if (isIt(node)) return node;
  return node.children.reduce<UiBox | null>((found, child) => found ?? boxIn(child, isIt), null);
};
const paneIn = (page: UiNode) =>
  boxIn(page, ({ element, maxHeight }) => element?.label === words.app.season && maxHeight !== undefined);
const titleIn = (page: UiNode) => boxIn(page, ({ element }) => element?.attributes?.["data-season-race"] !== undefined);

it.each(SCREENS.flatMap(([width, height]) => ([null, "board"] as const).map((opened) => ({ width, height, opened }))))(
  "stands the title in the middle of a page $width by $height, clear of the panel, with $opened open",
  ({ width, height, opened }) => {
    const outcome = {
      aspect: 1,
      line: words.aspectPage.won(longestName),
    } as SeasonRace["outcome"];
    const page = seasonScreen(
      {
        ...AT_REST,
        view: { state: "race", race: { ...RACE, over: true, outcome }, past: PAST },
        opened,
        feetIn: ({ head, foot }) => RACE.cards.map(({ aspectId }) => ({ aspectId, x: 0, y: foot, top: head + 60 })),
      },
      DOORS,
      { width, height, phone: width < 600 },
    );
    const [title, pane] = [titleIn(page)!, paneIn(page)!];
    const said = sizeWithin({ ...title, width: undefined }, title.width!);
    expect(title.offset![0] + title.width! / 2).toBe(width / 2);
    const isBeside = (width + said.width) / 2 <= pane.offset![0];
    expect(isBeside || title.offset![1] + said.height <= pane.offset![1]).toBe(true);
  },
);

const isSaying =
  (said: string) =>
  ({ children }: UiBox): boolean =>
    children.some((child) => child.kind === "text" && child.text === said);

const RICH = { lords: 1_234_567n * 10n ** 18n, fragments: 12_500 };
const NAMED = { ...WAYS, player: { name: "Gwenllian Aberffraws", portraitUrl: null, tier: undefined } };

const titleOver = (screen: PlaceScreen, facts: Partial<Parameters<typeof seasonScreen>[0]> = {}) => {
  const rooms: TowersRoom[] = [];
  const page = seasonScreen(
    {
      ...AT_REST,
      feetIn: (room) => {
        rooms.push(room);
        return RACE.cards.map(({ aspectId }) => ({ aspectId, x: 0, y: room.foot, top: room.head }));
      },
      ...facts,
    },
    DOORS,
    screen,
  );
  const title = titleIn(page)!;
  const top = title.offset![1];
  const said = sizeWithin({ ...title, width: undefined }, title.width!);
  const { top: headTop, headHeight } = placeMeasures(screen.phone);
  return {
    top,
    foot: top + said.height,
    across: said.width,
    towers: rooms[0]!.head,
    headTop,
    headFoot: headTop + headHeight,
  };
};

const computerPage = (width: number, height: number): PlaceScreen => {
  const scale = hudScaleFor(width, height);
  return { width: width / scale, height: height / scale, phone: false };
};

it.each([
  [1024, 768],
  [1280, 680],
  [1440, 900],
  [2560, 1080],
])(
  "stands the title whole on the top bar's line on a computer %s by %s, whoever plays and holds what",
  (width, height) => {
    const screen = computerPage(width, height);
    const outcome = { aspect: 1, line: words.aspectPage.won(longestName) } as SeasonRace["outcome"];
    for (const race of [RACE, { ...RACE, day: words.dayOfSeason("12", "50") }, { ...RACE, over: true, outcome }]) {
      const view = { state: "race", race, past: [] } as const;
      const [bare, full] = [titleOver(screen, { view }), titleOver(screen, { view, purse: RICH, ways: NAMED })];
      expect(full).toEqual(bare);
      expect((full.top + full.foot) / 2).toBeCloseTo((full.headTop + full.headFoot) / 2);
    }
    const start = { state: "race", race: { ...RACE, begins: true }, past: [] } as const;
    const [bare, full] = [
      titleOver(screen, { view: start }),
      titleOver(screen, { view: start, purse: RICH, ways: NAMED }),
    ];
    expect(full).toEqual(bare);
    expect(full.foot).toBeLessThan(full.towers);
  },
);

it("stands a phone's title evenly between the top bar and the towers", () => {
  const { top, foot, headFoot, towers } = titleOver({ width: 390, height: 844, phone: true });
  expect(top - headFoot).toBeCloseTo(towers - foot);
  expect(top).toBeGreaterThan(headFoot);
});

it("lets a phone's panel grow by its Join line into the water under the names", () => {
  const screen = { width: 390, height: 844, phone: true };
  const water = 70;
  const shown = seasonScreen(
    {
      ...AT_REST,
      view: { state: "race", race: RACE, past: PAST },
      pools: PRIZES,
      feetIn: ({ head, foot }) => RACE.cards.map(({ aspectId }) => ({ aspectId, x: 0, y: foot - water, top: head })),
    },
    { ...DOORS, joinFaction: close },
    screen,
  );
  const pane = paneIn(shown)!;
  expect(pane.maxHeight).toBeGreaterThanOrEqual(sizeWithin({ ...pane, maxHeight: undefined }, pane.width!).height);
});

it.each(["board", "prizes", "past"] as const)(
  "keeps the next season's Pre-register whole in a computer's window with %s open",
  (opened) => {
    const shown = seasonScreen(
      {
        ...AT_REST,
        view: { state: "race", race: RACE, past: PAST },
        pools: PRIZES,
        next: { title: "Season 3", line: "", isRegistered: false },
        opened,
        feetIn: () => [],
      },
      DOORS,
      { width: 1440, height: 900, phone: false },
    );
    const pane = paneIn(shown)!;
    expect(boxIn(pane, isSaying(words.preseason.register))).not.toBeNull();
    expect(sizeWithin({ ...pane, maxHeight: undefined }, pane.width!).height).toBeLessThanOrEqual(pane.maxHeight!);
  },
);

it.each(["result", "prizes", "past"] as const)(
  "shows every line again when the open %s goes away on a phone",
  (opened) => {
    const screen = { width: 390, height: 844, phone: true };
    expect(roomLeftBy(opened, screen)).toEqual(roomLeftBy(null, screen));
  },
);

it.each(SCREENS.flatMap(([width, height]) => ([null, "board"] as const).map((opened) => ({ width, height, opened }))))(
  "keeps the four towers and their names clear of the page at $width by $height, with $opened open",
  ({ width, height, opened }) => {
    const screen = { width, height, phone: width < 600 };
    const room = roomLeftBy(opened, screen);
    const camera = new PerspectiveCamera(FROM.fov, width / height, 0.1, 600);
    setCameraToPose(camera, towersInSight(SPANS, FROM, screen, room));
    camera.updateMatrixWorld();
    const seen = SPANS.flatMap(({ head, left, right, foot }) => [head, left, right, foot]).map((point) => {
      const { x, y } = new Vector3(...point).project(camera);
      return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height };
    });
    const [across, down] = [seen.map(({ x }) => x), seen.map(({ y }) => y)];
    expect(Math.min(...down)).toBeGreaterThan(room.head - HAIR);
    expect(Math.max(...down)).toBeLessThan(room.foot + HAIR);
    expect(Math.min(...across)).toBeGreaterThan(room.left - HAIR);
    expect(Math.max(...across)).toBeLessThan(room.right + HAIR);
  },
);

it.each(SCREENS.flatMap(([width, height]) => [true, false].map((begins) => ({ width, height, begins }))))(
  "leaves the full pace headline above the towers at $width with begins=$begins",
  ({ width, height, begins }) => {
    const screen = { width, height, phone: width < 600 };
    const cards = begins ? RACE.cards.map((card) => ({ ...card, height: 0 })) : RACE.cards;
    const race = { ...RACE, cards, begins, clock: { secondsLeft: 600, tickSeconds: 60 } };
    const title = titleOver(screen, { view: { state: "race", race, past: [] } });
    expect(title.towers - title.foot).toBe(TOWERS_FRAME.overTowers);
    if (screen.phone) expect(title.top - title.headFoot).toBe(TOWERS_FRAME.overTowers);
  },
);
