// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@/testing/screen";
import { SceneName } from "@/three/types";

/** Where the army and the site stand on screen: the test puts them in the map's open area or out of it. */
const onScreen = vi.hoisted(() => ({ point: { x: 700, y: 450 } }));
vi.mock("@/three/utils/project-hex-to-screen", () => ({ projectHexToScreen: () => onScreen.point }));

const { configManager, Position } = await import("@bibliothecadao/eternum");
const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { usePickArmy } = await import("@/ui/features/frontier/army/army-opens");
const { ARMY_SELECT_REQUEST_EVENT, requestArmySelection, takeArmySelectRequest } =
  await import("./worldmap-army-select-request");
const { MAP_CENTER, worldMapCamera } = await import("./worldmap-camera.test-support");
const { resolveWorldmapChunkFromHexPosition } = await import("./worldmap-chunk-selection-policy");
const { NativeFactStore } = await import("@bibliothecadao/eternum/game-client");
const { InGame } = await import("@/testing/in-game");

const ARMY = 7;
/** The army's tile and a site beside it, as the scene's hexes. */
const ARMY_HEX = { col: 4, row: 5 };
const SITE_HEX = { col: 6, row: 5 };
/** A point in the middle of the map's open area on either screen, and one off the screen. */
const inSight = (desktop: boolean) => (desktop ? { x: 720, y: 400 } : { x: 195, y: 300 });
const OUT_OF_SIGHT = { x: -500, y: -500 };

/** The screen: a desktop at 1440×900, or a phone at 390×844 below the HUD's desktop width. */
/** The world map taking the HUD's request as its handler does: the scene's own selection and camera run. */
const mapTakesRequest = async (world: ReturnType<typeof worldMapCamera>, frontier: boolean) => {
  Object.assign(world.scene, { isFrontierHud: () => frontier });
  const request = takeArmySelectRequest();
  if (!request) throw new Error("The HUD asked nothing");
  await world.scene.selectRequestedArmy(request);
};

/** A pick in the Armies list or the dock, through the hook both press (usePickArmy), on the world map. */
const pickFromArmiesList = (explorerId: number) => {
  window.history.replaceState({}, "", "/g/0xa1/1/map");
  const Row = () => {
    const pick = usePickArmy();
    return <button onClick={() => pick(explorerId)}>Army</button>;
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <InGame store={new NativeFactStore()}>
        <Row />
      </InGame>,
    ),
  );
  act(() => host.querySelector("button")!.click());
  act(() => root.unmount());
};

const selectedArmy = () => useUIStore.getState().entityActions.selectedEntityId;

const SCREENS = [
  ["a Frontier desktop", true, true],
  ["a Frontier phone", true, false],
  ["a Blitz desktop", false, true],
  ["a Blitz phone", false, false],
] as const;

beforeEach(() => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(MAP_CENTER);
  useUIStore.setState((state) => ({ entityActions: { ...state.entityActions, selectedEntityId: null } }));
});
afterEach(() => {
  takeArmySelectRequest();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Owner, 28 October 2026: "I mean picking from here should center the camera indeed its a player request".
describe("an army picked in the Armies list or the dock", () => {
  it.each(SCREENS)("on %s, is framed and selected, in sight or not", async (_, frontier, desktop) => {
    screen(desktop);
    for (const point of [inSight(desktop), OUT_OF_SIGHT]) {
      onScreen.point = point;
      const world = worldMapCamera(ARMY_HEX, { drawnAround: ARMY_HEX });

      pickFromArmiesList(ARMY);
      await mapTakesRequest(world, frontier);

      expect(selectedArmy()).toBe(ARMY);
      expect(world.aimed[0]).toEqual(ARMY_HEX);
    }
  });

  describe("whose pick opens a panel over the map's foot", () => {
    const foot = document.createElement("div");
    foot.setAttribute("data-hud-foot", "");
    beforeEach(() => {
      screen(false);
      document.body.append(foot);
    });
    afterEach(() => foot.remove());

    const PICKED = 660;
    const OPENED = 200;
    const pickedWith = async (panel: number, { laidOutAfter = 0, leavesTheMap = false, labelHeight = 0 } = {}) => {
      let top = PICKED;
      foot.getBoundingClientRect = () => ({ top, bottom: 844, left: 0, right: 390 }) as DOMRect;
      const world = worldMapCamera(ARMY_HEX, { drawnAround: ARMY_HEX });
      world.label.height = labelHeight || null;
      const stop = useUIStore.subscribe(async () => {
        for (let turn = 0; turn < laidOutAfter; turn += 1) await Promise.resolve();
        top = panel;
        if (leavesTheMap) world.shown.scene = SceneName.Hexception;
      });
      requestArmySelection(ARMY);
      await mapTakesRequest(world, true);
      stop();
      return world;
    };

    const framedAt = async (panel: number, laidOutAfter = 0) =>
      (await pickedWith(panel, { laidOutAfter })).framedAt.at(-1)!.z;

    it("is framed higher than above the foot, however late in the pick the panel is laid out", async () => {
      const abovePanel = await framedAt(OPENED);
      expect(abovePanel).toBeGreaterThan(await framedAt(PICKED));
      expect(await framedAt(OPENED, 20)).toBe(abovePanel);
    });

    it("goes lower only where its label would run under the top band", async () => {
      const lowered = async (panel: number, labelHeight: number) =>
        (await pickedWith(panel)).framedAt.at(-1)!.z - (await pickedWith(panel, { labelHeight })).framedAt.at(-1)!.z;
      expect(await lowered(PICKED, 120)).toBe(0);
      expect(await lowered(OPENED, 60)).toBe(0);
      expect(await lowered(OPENED, 120)).toBeGreaterThan(0);
    });

    it("is framed no more once the player has left the map", async () => {
      expect((await pickedWith(OPENED, { leavesTheMap: true })).aimed).toEqual([ARMY_HEX]);
    });
  });

  describe("on the map as it is drawn", () => {
    const chunkOf = (hex: typeof ARMY_HEX) => resolveWorldmapChunkFromHexPosition({ ...hex, chunkSize: 24 }).chunkKey;
    const pickedWithMapDrawnAt = async (drawn: typeof ARMY_HEX, selects = [true]) => {
      screen(false);
      const world = worldMapCamera(ARMY_HEX, { drawnAround: ARMY_HEX });
      const aimedAtRefresh: (typeof ARMY_HEX)[][] = [];
      const select = (world.scene as unknown as { onArmySelection: (id: number) => boolean }).onArmySelection;
      Object.assign(world.scene, {
        chunkSize: 24,
        currentChunk: chunkOf(drawn),
        updateVisibleChunks: async () => void aimedAtRefresh.push([...world.aimed]),
        onArmySelection: (id: number) => (selects.shift() ?? true) && select(id),
      });
      const beforeAFrame = new Promise((read) => requestAnimationFrame(() => read([...world.aimed])));
      requestArmySelection(ARMY);
      await mapTakesRequest(world, true);
      return { aimed: world.aimed, aimedAtRefresh, beforeAFrame: await beforeAFrame };
    };

    it("is brought into view in one move, once its panel stands", async () => {
      const { aimed, beforeAFrame } = await pickedWithMapDrawnAt(ARMY_HEX);
      expect(beforeAFrame).toEqual([]);
      expect(aimed[0]).toEqual(ARMY_HEX);
    });

    it("keeps its tile selected when the map answers the pick at once", async () => {
      screen(false);
      const world = worldMapCamera(ARMY_HEX, { drawnAround: ARMY_HEX });
      Object.assign(world.scene, {
        chunkSize: 24,
        currentChunk: chunkOf(ARMY_HEX),
        onArmySelection: (entityId: number) => {
          useUIStore.getState().selectOnMap({ kind: "army", entityId, tile: "own" });
          return true;
        },
      });
      let taken: Promise<void> | undefined;
      const mapAnswers = () => void (taken = mapTakesRequest(world, true));
      window.addEventListener(ARMY_SELECT_REQUEST_EVENT, mapAnswers, { once: true });

      pickFromArmiesList(ARMY);
      await taken;

      expect(useUIStore.getState().mapSelection).toEqual({ kind: "army", entityId: ARMY, tile: "own" });
    });

    it("is gone to at once when its part of the map is not the one drawn", async () => {
      const { beforeAFrame } = await pickedWithMapDrawnAt({ col: 400, row: 400 });
      expect(beforeAFrame).toEqual([ARMY_HEX]);
    });

    it("is gone to before the map is drawn again when it could not be selected", async () => {
      const { aimedAtRefresh } = await pickedWithMapDrawnAt(ARMY_HEX, [false]);
      expect(aimedAtRefresh).toEqual([[ARMY_HEX]]);
      expect(selectedArmy()).toBe(ARMY);
    });
  });

  it("with a coach step's target, frames both and opens the target's card", async () => {
    screen(true);
    const world = worldMapCamera(ARMY_HEX, { drawnAround: ARMY_HEX });

    requestArmySelection(ARMY, Position.fromNormalized({ x: SITE_HEX.col, y: SITE_HEX.row }));
    await mapTakesRequest(world, true);

    expect(world.aimed.length).toBeGreaterThan(1);
    expect(world.openedCards).toEqual([{ col: MAP_CENTER + SITE_HEX.col, row: MAP_CENTER + SITE_HEX.row }]);
  });
});

describe("Tab, the player's key to go to the next army", () => {
  it.each(SCREENS)("on %s, still brings the camera onto it and selects it", async (_, frontier, desktop) => {
    screen(desktop);
    const world = worldMapCamera(ARMY_HEX, { drawnAround: { col: 0, row: 0 } });
    Object.assign(world.scene, {
      isFrontierHud: () => frontier,
      selectableArmies: [{ entityId: ARMY }],
      armyIndex: -1,
      hasOrderInFlight: () => false,
      canArmyAct: () => true,
    });

    await (world.scene as unknown as { selectNextArmy: () => Promise<void> }).selectNextArmy();

    expect(selectedArmy()).toBe(ARMY);
    expect(world.aimed).toEqual([ARMY_HEX]);
  });
});
