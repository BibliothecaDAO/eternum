import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { BuildingType, TroopType, aspects } from "@bibliothecadao/types";

import { frontierPaintedBuildingPath } from "@/three/structures/frontier-painted-buildings";
import { worldYawBetween } from "@/three/utils/unit-facing";
import { ASPECT_HEX } from "@/tokens";
import { nonEmpty } from "@/testing/non-empty";
import { terrainHexToWorld, terrainNeighborCoordinates } from "@/three/terrain/terrain-coordinates";

import { createStudioBridge, type StudioWorld } from "./bridge";
import { cameraPosition, pathDuration, poseAt } from "./camera-path";
import {
  STUDIO_BUILDING_PATHS,
  STUDIO_PLACES,
  createStudioEndgameFixture,
  createStudioMistRequest,
  createStudioTerrainRequest,
  isInStudioMist,
  isOnLand,
} from "./fixture";
import { BASE_REALM_KIT_LEVELS } from "@/three/structures/base-realm-kit";

import { StudioStage } from "./stage";
import { STUDIO_TAKES, takePath, type StudioTake } from "./takes";
import { fightOutcome, type BattleSideCount } from "@/three/combat/fight-choreography";
import { isExploredCell } from "@/three/terrain/terrain-cell";
import { createEndgameFixture } from "../endgame-mist/fixture";
import { planGameEnd } from "@/three/effects/endgame/plan";
import { EndgameFixtureScene } from "../endgame-mist/fixture-scene";
import { configureEndgameField, isWhollyUnderEndgameMist, resetEndgameField } from "@/three/effects/endgame/field";
import { ENDGAME_SEQUENCE, endgameFrame } from "@/three/effects/endgame/sequence";

const FRAME = 1 / 60;

/**
 * The studio's stage on a land that answers but draws nothing: its clock, cues, walk and take playback are the real
 * ones; its models never load, so a moment that needs one (the attack, the fall, a tier) plays as nothing.
 */
function stageOnBareLand(onCue: (name: string, args: Record<string, unknown>) => void = () => {}) {
  const stage = new StudioStage(onCue);
  const terrain = {
    sampleSurface: () => ({ height: 0 }),
    sampleHeight: () => 0,
    present: vi.fn(),
    refreshPropOccupancy: vi.fn(),
    cancelShroudReveals: vi.fn(),
    queueShroudReveal: vi.fn(),
    whenShroudRevealed: vi.fn(),
  };
  Object.assign(stage, {
    context: { camera: new PerspectiveCamera(), controls: { target: new Vector3(), enabled: true }, terrain },
  });
  vi.spyOn(stage, "castReady").mockResolvedValue(undefined);
  return stage;
}

/** Runs frames at the world's speed until `settled` or the frame budget runs out. */
async function rollFrames(stage: StudioStage, speed: number, settled: () => boolean, seconds = 120) {
  for (let frame = 0; frame < 60 * seconds && !settled(); frame += 1) {
    stage.update(FRAME * speed);
    await Promise.resolve();
  }
}

function bridgeOver(stage: StudioStage) {
  const view = {
    setClean: vi.fn(),
    setLight: vi.fn(),
    setTake: vi.fn((name: string | null) => name === null && stage.pose()),
    frame: () => "landscape" as const,
  };
  const world: StudioWorld = {
    strike: vi.fn(),
    setClock: vi.fn(),
    setLight: vi.fn(),
    setWeather: vi.fn(),
    setSun: vi.fn(),
    hold: vi.fn(),
    frame: vi.fn(async (seconds: number) => {
      stage.update(seconds);
      return new Blob();
    }),
  };
  return { view, world, bridge: createStudioBridge(stage, world, view) };
}

describe.each([0.25, 1, 2])("at world speed %s×", (speed) => {
  it.each(Object.keys(STUDIO_TAKES))("the %s take plays every cue in order", async (name) => {
    const played: string[] = [];
    const stage = stageOnBareLand((trigger, args) => {
      played.push(trigger);
      if (trigger !== "strike") stage.trigger(trigger as never, args);
    });
    let ended = false;
    const path = STUDIO_TAKES[name as keyof typeof STUDIO_TAKES].path(stage.places());
    void stage.play(path).then(() => (ended = true));
    await rollFrames(stage, speed, () => ended, pathDuration(path) / speed + 1);
    const cues = path.cues ?? [];
    expect(ended).toBe(true);
    expect(played).toEqual(cues.toSorted((a, b) => a.at - b.at).map((cue) => cue.trigger));
  });

  it("the Hyperstructure take leaves the tower complete", async () => {
    const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
    let ended = false;
    void stage.play(STUDIO_TAKES["hyperstructure-rise"].path(stage.places())).then(() => (ended = true));
    await rollFrames(stage, speed, () => ended);
    expect(stage.status().hyperstructureProgress).toBe(100);
  });
});

describe("what is rolling", () => {
  it("stays the new take when it replaces one still playing, until the new one ends", async () => {
    const stage = stageOnBareLand();
    const { view, bridge } = bridgeOver(stage);
    const first = bridge.take("battle");
    const second = bridge.take("realm-tiers");
    await first;
    expect(view.setTake.mock.calls).toEqual([["battle"], ["realm-tiers"]]);
    await rollFrames(stage, 1, () => view.setTake.mock.calls.length > 2);
    await second;
    expect(view.setTake).toHaveBeenLastCalledWith(null);
  });

  it("is a path played from the keys, not idle, while it plays", async () => {
    const stage = stageOnBareLand();
    const { view, bridge } = bridgeOver(stage);
    void bridge.take("battle");
    const path = bridge.path({ keys: [{ t: 0 }, { t: 1, distance: 5 }] });
    await Promise.resolve();
    expect(view.setTake).toHaveBeenLastCalledWith("path");
    await rollFrames(stage, 1, () => view.setTake.mock.calls.at(-1)?.[0] === null);
    await path;
    expect(view.setTake.mock.calls).toEqual([["battle"], ["path"], [null]]);
  });

  it.each([
    ["reset", (bridge: ReturnType<typeof bridgeOver>["bridge"]) => bridge.reset()],
    ["stop", (bridge: ReturnType<typeof bridgeOver>["bridge"]) => bridge.stop()],
  ])("goes idle when the take is ended by %s", async (_, end) => {
    const stage = stageOnBareLand();
    const { view, bridge } = bridgeOver(stage);
    const take = bridge.take("realm-tiers");
    end(bridge);
    await take;
    expect(view.setTake.mock.calls).toEqual([["realm-tiers"], [null]]);
  });

  it("says nothing when the page leaves mid-take, or another world takes its place", async () => {
    const stage = stageOnBareLand();
    const { view, bridge } = bridgeOver(stage);
    const take = bridge.take("battle");
    stage.dispose();
    await expect(take).resolves.toBeUndefined();
    expect(view.setTake.mock.calls).toEqual([["battle"]]);
  });
});

describe("the set", () => {
  it.each(Object.entries(STUDIO_TAKES))("holds only what the %s take films while it rolls", async (name, take) => {
    const stage = stageOnBareLand();
    const { bridge } = bridgeOver(stage);
    void bridge.take(name);
    expect(stage.status().cast).toEqual([...take.cast]);
    stage.dispose();
  });

  it("frees a Mist that finishes loading after the stage came down", async () => {
    let loaded!: () => void;
    vi.spyOn(EndgameFixtureScene.prototype, "prepare").mockImplementation(
      () => new Promise<void>((resolve) => (loaded = resolve)),
    );
    const freed = vi.spyOn(EndgameFixtureScene.prototype, "dispose");
    const stage = stageOnBareLand();
    vi.mocked(stage.castReady).mockRestore();
    const { bridge } = bridgeOver(stage);
    const take = bridge.take("mist");
    stage.dispose();
    loaded();
    await take;
    expect(freed).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it("loads the Mist again after a failed load, freeing what the failed one built", async () => {
    const prepare = vi
      .spyOn(EndgameFixtureScene.prototype, "prepare")
      .mockRejectedValueOnce(new Error("a spire's model did not load"))
      .mockResolvedValueOnce(undefined);
    const freed = vi.spyOn(EndgameFixtureScene.prototype, "dispose");
    const stage = stageOnBareLand();
    vi.mocked(stage.castReady).mockRestore();
    const { bridge } = bridgeOver(stage);
    await expect(bridge.take("mist")).rejects.toThrow("a spire's model did not load");
    expect(freed).toHaveBeenCalledTimes(1);
    await stage.castReady();
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(stage.isCastReady()).toBe(true);
    stage.dispose();
    vi.restoreAllMocks();
  });

  it("settles a take whose cast was still loading when the stage came down, as one taken down under it", async () => {
    const stage = stageOnBareLand();
    const { bridge } = bridgeOver(stage);
    const take = bridge.take("mist");
    stage.dispose();
    await expect(take).resolves.toBeUndefined();
  });

  it("gives the set its trees and its light back on a reset", () => {
    const stage = stageOnBareLand();
    const { world, view, bridge } = bridgeOver(stage);
    void bridge.take("realm-tiers");
    bridge.reset();
    const occupied = vi.mocked(stage["context"]!.terrain.refreshPropOccupancy).mock.lastCall![0];
    expect(occupied(7, 5)).toBe(false);
    expect(vi.mocked(world.setSun).mock.lastCall).toEqual([null]);
    expect(vi.mocked(view.setLight).mock.lastCall).toEqual(["noon"]);
  });

  it("stands everything but the lone explorer and the season's Mist again on a reset", () => {
    const stage = stageOnBareLand();
    const { bridge } = bridgeOver(stage);
    void bridge.take("battle");
    bridge.reset();
    expect(stage.status().cast).toEqual([
      "realm",
      "guard",
      "hyperstructure",
      "battle",
      "castles",
      "column",
      "banner",
      "buildings",
      "king",
      "rivals",
    ]);
  });

  it.each(["landscape", "portrait"] as const)(
    "films the realm in %s with no guard in front of it or behind it on screen, and guards still beside it",
    (frame) => {
      const stage = stageOnBareLand();
      const armies = { place: vi.fn(), withdraw: vi.fn(), clearFallen: vi.fn() };
      Object.assign(stage, { armies });
      const start = stage.pose();
      const path = takePath(STUDIO_TAKES["realm-tiers"], stage.places(), frame);
      void stage.play(path);
      const guards: readonly { col: number; row: number }[] = STUDIO_PLACES.guards;
      const standing = armies.place.mock.calls.map(([army]) => army.hex).filter((hex) => guards.includes(hex));
      const realm = terrainHexToWorld(STUDIO_PLACES.realm.col, STUDIO_PLACES.realm.row);
      const eyes = Array.from({ length: 105 }, (_, tenth) => cameraPosition(poseAt(path, tenth / 10, start)));
      const asideOfLens = ({ col, row }: { col: number; row: number }, [eyeX, , eyeZ]: [number, number, number]) => {
        const guard = terrainHexToWorld(col, row);
        const lens = { x: eyeX - realm.x, z: eyeZ - realm.z };
        return Math.abs((guard.x - realm.x) * lens.z - (guard.z - realm.z) * lens.x) / Math.hypot(lens.x, lens.z);
      };
      const overRealm = (hex: { col: number; row: number }) => eyes.some((eye) => asideOfLens(hex, eye) < 0.9);
      expect(nonEmpty(standing).filter(overRealm)).toEqual([]);
      expect(standing.length).toBeGreaterThanOrEqual(2);
    },
  );
});

it("plays the battle down the whole line as confirmed battles from their troop counts, two of its defenders beasts", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  const armies = { place: vi.fn(), withdraw: vi.fn(), update: vi.fn(), clearFallen: vi.fn() };
  const battles: { attackerId: number; attacker: BattleSideCount; defender: BattleSideCount }[] = [];
  const combatBridge = {
    replayIndexed: ({ battleData }: { battleData: (typeof battles)[number] }) => battles.push(battleData),
    update: vi.fn(),
  };
  Object.assign(stage, { armies, combatBridge });
  let ended = false;
  void stage.play(STUDIO_TAKES.battle.path(stage.places())).then(() => (ended = true));
  await rollFrames(stage, 1, () => ended);

  expect(battles.map(({ attackerId }) => attackerId).toSorted((a, b) => a - b)).toEqual([1, 3, 5, 7, 9]);
  const outcomes = battles.map(({ attacker, defender }) => fightOutcome(attacker, defender));
  expect(outcomes.filter(({ defenderFalls }) => defenderFalls)).toHaveLength(3);
  expect(outcomes.filter(({ attackerFalls }) => attackerFalls)).toHaveLength(1);
  expect(nonEmpty(outcomes).every(({ attackerStruck, defenderStruck }) => attackerStruck && defenderStruck)).toBe(true);
});

it("marches the column on foot: each of its twelve armies, in three ranks of four, walks ten hexes east and keeps its place", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  const armies = {
    place: vi.fn(),
    withdraw: vi.fn(),
    update: vi.fn(),
    march: vi.fn((_entityId: number, _route: { col: number; row: number }[]) => {}),
    positionOf: () => undefined,
  };
  Object.assign(stage, { armies });
  let ended = false;
  void stage.play(STUDIO_TAKES["armies-marching"].path(stage.places())).then(() => (ended = true));
  await rollFrames(stage, 1, () => ended);
  expect(armies.march.mock.calls.map(([, route]) => [route[0], route.at(-1)])).toEqual(
    [14, 15, 16].flatMap((row) =>
      [2, 1, 0, -1].map((col) => [
        { col, row },
        { col: col + 10, row },
      ]),
    ),
  );
  const marchers = armies.place.mock.calls
    .map(([army]) => army)
    .filter(({ hex }) => STUDIO_PLACES.routes.some(([from]) => from!.col === hex.col && from!.row === hex.row));
  expect(new Set(marchers.map(({ hex }) => `${hex.col},${hex.row}`)).size).toBe(12);
  expect(new Set(marchers.map(({ category }) => category))).toEqual(new Set([TroopType.Knight, TroopType.Archer]));
});

it("gathers five armies on the hexes round the banner, each from five hexes west of its place", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  const armies = {
    place: vi.fn(),
    withdraw: vi.fn(),
    update: vi.fn(),
    march: vi.fn((_entityId: number, _route: { col: number; row: number }[]) => {}),
    positionOf: () => undefined,
  };
  Object.assign(stage, { armies });
  let ended = false;
  void stage.play(STUDIO_TAKES["under-banners"].path(stage.places())).then(() => (ended = true));
  await rollFrames(stage, 1, () => ended);
  const banner = STUDIO_PLACES.banner;
  const arrivals = armies.march.mock.calls.map(([, route]) => route.at(-1)!);
  expect(arrivals).toHaveLength(5);
  for (const arrival of nonEmpty(arrivals))
    expect(terrainNeighborCoordinates(banner.col, banner.row)).toContainEqual(arrival);
  for (const [, route] of nonEmpty(armies.march.mock.calls))
    expect(route[0]).toEqual({ col: route.at(-1)!.col - 5, row: route.at(-1)!.row });
});

describe("a recording", () => {
  it("steps the take frame by frame at the rate asked, sends every frame in order and gives the world back", async () => {
    const played: string[] = [];
    const stage = stageOnBareLand((trigger, args) => {
      played.push(trigger);
      if (trigger !== "strike") stage.trigger(trigger as never, args);
    });
    const { world, bridge } = bridgeOver(stage);
    const posted: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        posted.push(url);
        return { ok: true, status: 200 };
      }),
    );
    const sink = "http://127.0.0.1:1/frame";
    const realNow = performance.now;
    const realRandom = Math.random;
    const stamps: number[] = [];
    vi.mocked(world.frame).mockImplementation(async (seconds) => {
      stage.update(seconds);
      stamps.push(performance.now());
      return new Blob();
    });
    const result = await bridge.record({ take: "battle", frame: "landscape", fps: 30, sink });
    vi.unstubAllGlobals();
    const frames = Math.ceil((pathDuration(STUDIO_TAKES.battle.path(stage.places())) + 0.6) * 30);
    expect(result.frames).toBe(frames);
    expect(vi.mocked(world.frame).mock.calls).toEqual([[0], ...Array.from({ length: frames }, () => [1 / 30])]);
    expect(posted).toEqual(Array.from({ length: frames }, (_, index) => `${sink}/${index}`));
    expect(played).toEqual(Array.from({ length: 5 }, () => "attack"));
    expect(vi.mocked(world.hold).mock.calls).toEqual([[true], [false]]);
    expect(
      stamps.slice(1).every((stamp, index) => Math.abs(stamp - stamps[index] - 1000 / 30) < 1e-6) &&
        stamps.length === frames + 1,
    ).toBe(true);
    expect([performance.now, Math.random]).toEqual([realNow, realRandom]);
  });
});

it("stands each building Frontier draws once, a tiered one at its last tier, each on its own hex", () => {
  expect(STUDIO_BUILDING_PATHS).toContain(frontierPaintedBuildingPath(BuildingType.ResourceWheat, 5));
  expect(STUDIO_BUILDING_PATHS).not.toContain(frontierPaintedBuildingPath(BuildingType.ResourceWheat, 1));
  expect(STUDIO_BUILDING_PATHS).toContain(frontierPaintedBuildingPath(BuildingType.ScoutsLodge));
  expect(STUDIO_BUILDING_PATHS).toContain(frontierPaintedBuildingPath(BuildingType.Garden));
  expect(new Set(STUDIO_BUILDING_PATHS).size).toBe(STUDIO_BUILDING_PATHS.length);
  expect(new Set(STUDIO_PLACES.buildings.map(({ col, row }) => `${col},${row}`)).size).toBe(
    STUDIO_BUILDING_PATHS.length,
  );
  expect(nonEmpty(STUDIO_PLACES.buildings).every(isOnLand)).toBe(true);
});

it("founds the realm: its site stays empty for the wait, then the Settlement rises out of the ground", () => {
  const stage = stageOnBareLand();
  const realm = {
    group: { visible: false },
    setMatrixAt: vi.fn((_index: number, _matrix: Matrix4) => {}),
    updateAnimations: vi.fn(),
  };
  Object.assign(stage, { realms: [realm], realmHeights: [2] });
  const baseHeight = () => new Vector3().setFromMatrixPosition(realm.setMatrixAt.mock.calls.at(-1)![1]).y;
  const roll = (seconds: number) => {
    for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) stage.update(FRAME);
  };

  stage.trigger("found", { after: 1 });
  roll(0.9);
  expect(realm.group.visible).toBe(false);
  roll(1.2);
  expect(realm.group.visible).toBe(true);
  expect(baseHeight()).toBeCloseTo(0.025);
});

it("stands one Knight before the realm in the king's take, facing it, with the realm standing at its last level from the first frame", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  const armies = { place: vi.fn(), withdraw: vi.fn(), update: vi.fn(), march: vi.fn(), clearFallen: vi.fn() };
  const realms = BASE_REALM_KIT_LEVELS.map(() => ({
    group: { visible: false },
    setMatrixAt: vi.fn(),
    updateAnimations: vi.fn(),
  }));
  Object.assign(stage, { armies, realms, realmHeights: realms.map(() => 1) });
  const { bridge } = bridgeOver(stage);
  void bridge.take("king");
  stage.update(FRAME);

  const { king, realm } = STUDIO_PLACES;
  const atKing = armies.place.mock.calls
    .map(([army]) => army)
    .filter(({ hex }) => hex.col === king.col && hex.row === king.row);
  expect(atKing.at(-1)).toMatchObject({ category: TroopType.Knight });
  const yawToRealm = worldYawBetween(terrainHexToWorld(king.col, king.row), terrainHexToWorld(realm.col, realm.row));
  expect(atKing.at(-1).yaw).toBeCloseTo(yawToRealm);
  const last = BASE_REALM_KIT_LEVELS.length - 1;
  expect(stage.status().realmLevel).toBe(last);
  expect(realms.map(({ group }) => group.visible)).toEqual(realms.map((_, level) => level === last));
});

it("brings three armies of each Aspect, in its colour, two hexes in from its own side to halt facing the clearing", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  const armies = { place: vi.fn(), withdraw: vi.fn(), update: vi.fn(), march: vi.fn(), clearFallen: vi.fn() };
  Object.assign(stage, { armies });
  stage.reset(STUDIO_TAKES["aspects-face-off"].cast);
  let ended = false;
  void stage.play(STUDIO_TAKES["aspects-face-off"].path(stage.places())).then(() => (ended = true));
  await rollFrames(stage, 1, () => ended);

  const { faceOff } = STUDIO_PLACES;
  const reach = ({ col, row }: { col: number; row: number }) =>
    Math.max(Math.abs(col - faceOff.col), Math.abs(row - faceOff.row));
  const routes = armies.march.mock.calls.map(([, route]) => route as { col: number; row: number }[]);
  expect(routes).toHaveLength(12);
  for (const route of nonEmpty(routes)) {
    expect(route).toHaveLength(3);
    expect(reach(route.at(-1)!)).toBeLessThan(reach(route[0]!));
  }
  const colours = armies.place.mock.calls.map(([army]) => army.color);
  expect(new Set(colours)).toEqual(new Set(aspects.map(({ id }) => ASPECT_HEX[id])));
});

it("explores one hex at a time as the map does: a one-hex walk with its Mist lifted at once, then a rest once he stands", async () => {
  const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
  let walking = false;
  const armies = {
    place: vi.fn(),
    withdraw: vi.fn(),
    update: vi.fn(),
    march: vi.fn((_entityId: number, _hexes: { col: number; row: number }[]) => (walking = true)),
    clearFallen: vi.fn(),
    isMoving: () => walking,
    positionOf: () => undefined,
  };
  const finds = [STUDIO_PLACES.rift, STUDIO_PLACES.fragmentMine].map((hex) => ({ hex, model: { visible: true } }));
  const land = (name: string) => ({ page: name, mask: null });
  const route = STUDIO_PLACES.exploration;
  const lands = { clear: land("clear"), misty: route.map((_, step) => land(`misty-${step}`)) };
  Object.assign(stage, { armies, finds, lands, land: "land" });
  const terrain = (stage as unknown as { context: { terrain: Record<string, ReturnType<typeof vi.fn>> } }).context
    .terrain;
  const events: string[] = [];
  terrain.present = vi.fn(([, page]: string[]) => events.push(`present ${page}`));
  terrain.queueShroudReveal.mockImplementation((col: number, row: number) => events.push(`reveal ${col}:${row}`));
  terrain.whenShroudRevealed.mockImplementation((_col: number, _row: number, shown: () => void) => shown());

  stage.reset(STUDIO_TAKES.explorer.cast);
  expect(events).toEqual(["present misty-0"]);
  expect(finds.map(({ model }) => model.visible)).toEqual([false, false]);
  stage.trigger("explore");
  for (let frame = 0; frame < 120; frame += 1) stage.update(FRAME);
  expect(armies.march).toHaveBeenCalledTimes(1);
  for (let step = 2; step < route.length; step += 1) {
    walking = false;
    for (let frame = 0; frame < 30; frame += 1) stage.update(FRAME);
    expect(armies.march).toHaveBeenCalledTimes(step - 1);
    for (let frame = 0; frame < 30; frame += 1) stage.update(FRAME);
    expect(armies.march).toHaveBeenCalledTimes(step);
  }
  expect(armies.march.mock.calls.map(([, hexes]) => hexes)).toEqual(
    nonEmpty(route.slice(1)).map((hex, step) => [route[step], hex]),
  );

  const presents = events.flatMap((event, index) => (event.startsWith("present") ? [index] : []));
  expect(presents.map((index) => events[index])).toEqual(lands.misty.map(({ page }) => `present ${page}`));
  for (const index of nonEmpty([...presents.keys()].slice(1))) {
    const queued = events
      .slice(presents[index - 1]! + 1, presents[index])
      .map((event) => event.slice("reveal ".length));
    const shown = createStudioMistRequest(index).cells.filter((cell) => isExploredCell(cell));
    const shownBefore = new Set(
      createStudioMistRequest(index - 1)
        .cells.filter((cell) => isExploredCell(cell))
        .map(({ col, row }) => `${col}:${row}`),
    );
    expect(queued.toSorted()).toEqual(
      shown
        .map(({ col, row }) => `${col}:${row}`)
        .filter((key) => !shownBefore.has(key))
        .toSorted(),
    );
  }
  expect(finds.map(({ model }) => model.visible)).toEqual([true, true]);
  expect(isInStudioMist(STUDIO_PLACES.rift) && isInStudioMist(STUDIO_PLACES.fragmentMine)).toBe(true);
  expect(nonEmpty(createStudioMistRequest(null).cells).every((cell) => isExploredCell(cell))).toBe(true);
});

it("lays the land once and keeps the explorer's Mist on a page of its own, beside the land and never over it", () => {
  const land = createStudioTerrainRequest().cells.map(({ col, row }) => `${col}:${row}`);
  const mist = createStudioMistRequest(null).cells.map(({ col, row }) => `${col}:${row}`);
  expect(new Set([...land, ...mist]).size).toBe(land.length + mist.length);
  expect(mist.length).toBeLessThan(land.length);
  expect(
    nonEmpty(createStudioTerrainRequest().cells).every((cell) => isExploredCell(cell) && !isInStudioMist(cell)),
  ).toBe(true);
  expect(createStudioMistRequest(0).cells.some((cell) => !isExploredCell(cell))).toBe(true);
  expect(isInStudioMist(STUDIO_PLACES.realm)).toBe(false);
});

it("explores only in a take that casts the explorer, and leaves the free set's land clear", () => {
  const stage = stageOnBareLand();
  const armies = { place: vi.fn(), withdraw: vi.fn(), update: vi.fn(), march: vi.fn(), clearFallen: vi.fn() };
  const land = (name: string) => ({ page: name, mask: null });
  const lands = { clear: land("clear"), misty: STUDIO_PLACES.exploration.map((_, step) => land(`misty-${step}`)) };
  Object.assign(stage, { armies, lands, land: "land" });
  const terrain = (stage as unknown as { context: { terrain: Record<string, ReturnType<typeof vi.fn>> } }).context
    .terrain;
  terrain.present = vi.fn();

  stage.reset();
  stage.trigger("explore");
  for (let frame = 0; frame < 60; frame += 1) stage.update(FRAME);
  expect(armies.march).not.toHaveBeenCalled();
  expect(terrain.present.mock.calls.map(([pages]) => pages[1])).toEqual(["clear"]);
});

it("rolls the season's Mist over the studio's land at the game's own pace, no farther than over the endgame lab's board", () => {
  const reachOver = ({
    request,
    spires,
    realm,
  }: Pick<ReturnType<typeof createEndgameFixture>, "request" | "spires" | "realm">) =>
    planGameEnd(request.cells, spires, realm)!.maximumReach;
  const studio = createStudioEndgameFixture();
  const held = new Set(nonEmpty(studio.request.cells).map(({ col, row }) => `${col}:${row}`));
  expect(nonEmpty([studio.realm, ...studio.spires]).filter(({ col, row }) => !held.has(`${col}:${row}`))).toEqual([]);
  expect(reachOver(studio)).toBeLessThanOrEqual(reachOver(createEndgameFixture()));
});

const ORB_HEIGHT = 3;

it("fells each army the season's Mist covers, nearest the spires first, and every one once it has settled", () => {
  const stage = stageOnBareLand();
  const armies = {
    place: vi.fn(),
    withdraw: vi.fn(),
    update: vi.fn(),
    march: vi.fn(),
    clearFallen: vi.fn(),
    fall: vi.fn(),
  };
  Object.assign(stage, { armies });
  const veil = createStudioEndgameFixture();
  const plan = planGameEnd(veil.request.cells, veil.spires, veil.realm)!;
  const origins = veil.spires.map(({ col, row }) => {
    const { x, z } = terrainHexToWorld(col, row);
    return new Vector3(x, ORB_HEIGHT, z);
  });
  const fallenBy = (seconds: number) => {
    armies.fall.mockClear();
    stage.reset(STUDIO_TAKES.mist.cast);
    configureEndgameField(plan, endgameFrame(seconds), origins);
    stage.update(FRAME);
    return armies.fall.mock.calls.map(([entityId]) => entityId as number);
  };
  const reachOf = (entityId: number, first: number) => {
    const { col, row } = STUDIO_PLACES.caught[entityId - first]!;
    const { x, z } = terrainHexToWorld(col, row);
    return Math.min(...origins.map((origin) => origin.distanceTo(new Vector3(x, 0, z))));
  };
  const caught = nonEmpty(STUDIO_PLACES.caught);
  const all = fallenBy(ENDGAME_SEQUENCE.duration);
  expect(all).toHaveLength(caught.length);
  const first = Math.min(...all);
  expect(fallenBy(ENDGAME_SEQUENCE.burstAt)).toEqual([]);
  let before: number[] = [];
  let partial = false;
  for (let seconds = ENDGAME_SEQUENCE.burstAt; seconds <= ENDGAME_SEQUENCE.duration; seconds += 0.25) {
    const fallen = fallenBy(seconds);
    expect(fallen).toEqual(expect.arrayContaining(before));
    const standing = all.filter((entityId) => !fallen.includes(entityId));
    if (fallen.length > 0 && standing.length > 0) {
      partial = true;
      expect(Math.max(...fallen.map((id) => reachOf(id, first)))).toBeLessThanOrEqual(
        Math.min(...standing.map((id) => reachOf(id, first))),
      );
    }
    before = fallen;
  }
  expect(partial).toBe(true);
  configureEndgameField(plan, endgameFrame(ENDGAME_SEQUENCE.duration), origins);
  const ground = ({ col, row }: { col: number; row: number }) => {
    const { x, z } = terrainHexToWorld(col, row);
    return new Vector3(x, 0, z);
  };
  expect(isWhollyUnderEndgameMist(ground(veil.realm), veil.realm)).toBe(false);
  expect(isWhollyUnderEndgameMist(ground(caught[0]!), caught[0]!)).toBe(true);
  resetEndgameField();
});

const PLACES = stageOnBareLand().places();
const takeOf = (name: keyof typeof STUDIO_TAKES): StudioTake => STUDIO_TAKES[name];
const pathOf = (name: keyof typeof STUDIO_TAKES) => takeOf(name).path(PLACES);
const TRACKING_TAKES = nonEmpty(
  (Object.keys(STUDIO_TAKES) as (keyof typeof STUDIO_TAKES)[]).filter((name) => pathOf(name).follow),
);

it("tracks every army a take sends across the land with its camera, not with keys at fixed seconds", () => {
  const sendsAcross = (Object.keys(STUDIO_TAKES) as (keyof typeof STUDIO_TAKES)[]).filter((name) => {
    const triggers = new Set((pathOf(name).cues ?? []).map(({ trigger }) => trigger));
    return triggers.has("march") || triggers.has("explore");
  });
  expect(sendsAcross.toSorted()).toEqual(TRACKING_TAKES.toSorted());
});

describe.each([0, 4])("an army walking %s units a second", (pace) => {
  it.each(TRACKING_TAKES)("stays in frame on every frame of the %s take", async (name) => {
    const stage = stageOnBareLand((trigger, args) => stage.trigger(trigger as never, args));
    let seconds = 0;
    const path = takeOf(name).path(stage.places());
    const [x, y, z] = path.follow!.from;
    const standing = () => new Vector3(x + pace * seconds, y, z);
    const armies = {
      place: vi.fn(),
      withdraw: vi.fn(),
      update: vi.fn(),
      march: vi.fn(),
      clearFallen: vi.fn(),
      isMoving: () => false,
      positionOf: () => standing(),
    };
    Object.assign(stage, { armies });
    const camera = (stage as unknown as { context: { camera: PerspectiveCamera } }).context.camera;
    const offFrame: number[] = [];
    let ended = false;
    void stage.play(path).then(() => (ended = true));
    for (let frame = 0; frame < 60 * 30 && !ended; frame += 1) {
      seconds += FRAME;
      stage.update(FRAME);
      await Promise.resolve();
      camera.updateMatrixWorld();
      const seen = standing().project(camera);
      if (Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1 || seen.z > 1) offFrame.push(frame);
    }
    expect(ended).toBe(true);
    expect(offFrame).toEqual([]);
  });
});
