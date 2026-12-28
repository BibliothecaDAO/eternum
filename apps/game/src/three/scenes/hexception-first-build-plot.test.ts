// @vitest-environment jsdom
import { BUILDINGS_CENTER, BuildingType, StructureType } from "@bibliothecadao/types";
import { afterEach, expect, it } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";

import { firstBuildPlot } from "./hexception-first-build-plot";

const { default: HexceptionScene } = await import("./hexception");

const [COL, ROW] = BUILDINGS_CENTER;
// Along the castle's row: one plot away, two away, and three away.
const NEAR = { col: COL + 1, row: ROW };
const MIDDLE = { col: COL - 2, row: ROW };
const FAR = { col: COL + 3, row: ROW };

afterEach(() => useUIStore.setState({ wantedBuild: null }));

it("marks the open plot nearest the castle, whatever order the plots come in, and none when none is open", () => {
  expect(firstBuildPlot([FAR, NEAR, MIDDLE])).toEqual(NEAR);
  expect(firstBuildPlot([MIDDLE, FAR])).toEqual(MIDDLE);
  expect(firstBuildPlot([])).toBeNull();
});

it("breaks a tie between equally near plots the same way every time: the lower row, then the lower column", () => {
  const left = { col: COL - 1, row: ROW };
  const right = { col: COL + 1, row: ROW };
  expect(firstBuildPlot([right, left])).toEqual(left);
  expect(firstBuildPlot([left, right])).toEqual(left);
});

/** The realm's board with three open plots, its highlights recorded as the plots they light. */
const board = () => {
  const lit: { col: number; row: number }[][] = [];
  const taught: ({ col: number; row: number } | null)[] = [];
  const bare = new Set<string>();
  let leftToLight: { col: number; row: number }[] = [];
  const scene = Object.assign(Object.create(HexceptionScene.prototype), {
    highlights: [FAR, NEAR, MIDDLE],
    pinnedPlots: [],
    storeUnsubscribes: [],
    newRingRadius: null,
    isEntered: false,
    buildings: [],
    structureStage: 0,
    shownRealmId: 0,
    game: { store: { get: () => undefined } },
    proceduralTerrain: { present: () => {}, writeVillage: () => {} },
    interactiveHexManager: {
      renderAllHexes: () => {},
      leaveToLight: (hexes: { col: number; row: number }[]) => (leftToLight = hexes),
      setBandBare: ({ col, row }: { col: number; row: number }, isBare: boolean) =>
        isBare ? bare.add(`${col},${row}`) : bare.delete(`${col},${row}`),
    },
    reconcileAllBuildingInstances: () => {},
    highlightHexManager: {
      markPlots: (hexes: { col: number; row: number }[]) => lit.push(hexes),
      setTeachHex: (hex: { col: number; row: number } | null) => taught.push(hex),
    },
  });
  return {
    scene,
    litNow: () => lit.at(-1),
    taughtNow: () => taught.at(-1),
    leftToLightNow: () => leftToLight,
    isBare: ({ col, row }: { col: number; row: number }) => bare.has(`${col},${row}`),
  };
};

it("lights the plot for the realm's first build once the realm is shown, and nothing once there is none", () => {
  const view = board();
  view.scene.presentGrid({}, StructureType.Realm);
  expect(view.litNow()).toEqual([]);
  expect(view.taughtNow()).toBeNull();

  useUIStore.setState({ wantedBuild: BuildingType.ResourceKnightT1 });
  view.scene.presentGrid({}, StructureType.Realm);
  expect(view.litNow()).toEqual([]);
  expect(view.taughtNow()).toEqual(NEAR);
  expect(view.leftToLightNow()).toEqual([NEAR]);
});

it("moves the mark to the next nearest plot when its plot is built on, and lights the one plot a ghost stands on", () => {
  useUIStore.setState({ wantedBuild: BuildingType.ResourceKnightT1 });
  const view = board();
  view.scene.presentGrid({}, StructureType.Realm);
  view.scene.updateBuildingHighlight(NEAR, true);
  expect(view.taughtNow()).toEqual(MIDDLE);
  expect(view.leftToLightNow()).toEqual([MIDDLE]);
  expect(view.isBare(NEAR)).toBe(true);

  view.scene.pinnedPlots = [FAR];
  view.scene.updateBuildingHighlight(NEAR, false);
  expect(view.taughtNow()).toEqual(NEAR);
  expect(view.litNow()).toEqual([FAR]);

  view.scene.pinnedPlots = [NEAR];
  view.scene.updateBuildingHighlight(NEAR, false);
  expect(view.isBare(NEAR)).toBe(false);
  expect(view.taughtNow()).toBeNull();
  expect(view.litNow()).toEqual([NEAR]);
  expect(view.leftToLightNow()).toEqual([NEAR]);
});

it("puts the lesson's plot out when the build is no longer asked for while a ghost stands on another", () => {
  useUIStore.setState({ wantedBuild: BuildingType.ResourceWheat });
  const view = board();
  view.scene.lightPlotsAsWanted();
  view.scene.pinnedPlots = [FAR];
  view.scene.updateBuildingHighlight(NEAR, false);
  expect(view.taughtNow()).toEqual(NEAR);

  useUIStore.setState({ wantedBuild: null });
  expect(view.taughtNow()).toBeNull();
  expect(view.litNow()).toEqual([FAR]);
  expect(view.leftToLightNow()).toEqual([FAR]);
  view.scene.storeUnsubscribes.forEach((stop: () => void) => stop());
});
