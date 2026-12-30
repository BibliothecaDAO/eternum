import { setBlockTimestampSource } from "@bibliothecadao/eternum";
import { WorldSpatialProjection, type GameSyncFact } from "@bibliothecadao/eternum/game-sync";
import { Scene } from "three";
import { hash } from "starknet";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { FELT_CENTER } from "@/ui/config";
import { frontierDay } from "@/ui/features/frontier/deploy/deploy-fixture";

import explorerFixture from "../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { ClipTroopArmyLayer, type ClipTroopArmyPresentation } from "../characters/clip-troops/clip-troop-army-layer";
import type { MapPlateScope } from "../map-plates/map-plate-layer";
import { getWorldPositionForHex } from "../utils";
import { ArmyManager } from "./army-manager";

type Hex = { col: number; row: number };

const GAME = 1;
const VIEW = "0,0";
const FAR_VIEW = "120,120";
const HOME = 7;

let close: (() => void) | undefined;
let figures: { army: number; x: number; z: number }[];

const at = (army: number, { x, z }: { x: number; z: number }) => ({
  army,
  x: Number(x.toFixed(2)),
  z: Number(z.toFixed(2)),
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  figures = [];
  useUIStore.setState({ showBlankOverlay: false });
  vi.spyOn(ClipTroopArmyLayer.prototype, "update").mockImplementation(() => {});
  vi.spyOn(ClipTroopArmyLayer.prototype, "sync").mockImplementation((drawn: readonly ClipTroopArmyPresentation[]) => {
    figures = drawn.map(({ entityId, position }) => at(entityId, position));
  });
});

afterEach(() => {
  close?.();
  close = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const labels = (): MapPlateScope =>
  ({
    setLabel: () => {},
    setPosition: () => {},
    removeLabel: () => {},
    removeMany: () => {},
    retainOnly: () => {},
    clear: () => {},
    setHover: () => {},
    clearHover: () => {},
    dispose: () => {},
  }) as never;

const keyOf = (keys: (number | boolean)[]) => hash.computePoseidonHashOnElements(keys.map((key) => BigInt(key)));

function openMap() {
  const { store, row: home } = frontierDay();
  store.applyFacts([{ model: "Structure", key: "0x7", value: { ...home, owner: 0n } }]);
  const projection = new WorldSpatialProjection({ store });
  projection.start();
  const held: (() => void)[] = [];
  let holding = false;
  const work = {
    schedule: <T>(_lane: string, run: () => T | Promise<T>) =>
      new Promise<T>((resolve, reject) => {
        const start = () => void Promise.resolve().then(run).then(resolve, reject);
        if (holding) held.push(start);
        else start();
      }),
  };
  const manager = new ArmyManager(
    new Scene(),
    { width: 48, height: 48 },
    projection,
    labels(),
    { troopsBeforeBlow: () => undefined } as never,
    undefined,
    { store } as never,
    undefined,
    24,
    work,
  );
  const tiles = new Map<number, string>();
  close = () => {
    manager.destroy();
    projection.dispose();
    setBlockTimestampSource(null);
  };

  const leaves = (id: number): GameSyncFact[] =>
    tiles.has(id) ? [{ model: "TileOccupancy", key: tiles.get(id)!, value: null }] : [];
  const stands = (id: number, hex: Hex): GameSyncFact[] => {
    const tile = { game_id: GAME, alt: false, col: hex.col + FELT_CENTER(), row: hex.row + FELT_CENTER() };
    const key = keyOf([GAME, false, tile.col, tile.row]);
    const facts = [
      ...leaves(id),
      { model: "TileOccupancy", key, value: { ...tile, entity_id: id, category: 15, is_structure: false } } as const,
    ];
    tiles.set(id, key);
    return facts;
  };
  const hear = (facts: GameSyncFact[]) => {
    store.applyFacts(facts);
    projection.flush();
  };
  const settle = async () => {
    for (let frame = 0; frame < 40; frame++) {
      await vi.advanceTimersByTimeAsync(16);
      manager.update(0.5);
    }
  };
  return {
    look: (view = VIEW) => manager.updateChunk(view),
    arrive: (id: number, hex: Hex) => {
      const { value } = explorerFixture.expected;
      hear([
        ...stands(id, hex),
        { model: "ArmyDay", key: keyOf([GAME, id]), value: { game_id: GAME, explorer_id: id, day: 0 } },
        {
          model: "ArmyProgress",
          key: keyOf([GAME, id]),
          value: { game_id: GAME, explorer_id: id, logistics: 0, oath_slots: 0, oaths: 0, oath_pick: 0 },
        },
        {
          model: "ExplorerTroops",
          key: keyOf([GAME, id]),
          value: {
            ...value,
            game_id: GAME,
            explorer_id: id,
            owner: HOME,
            troops: { ...value.troops, category: "Knight", tier: "T1", count: 100n },
          },
        },
      ]);
    },
    move: (id: number, hex: Hex) => hear(stands(id, hex)),
    go: (id: number) => hear([...leaves(id), { model: "ExplorerTroops", key: keyOf([GAME, id]), value: null }]),
    settle,
    holdLoading: () => {
      holding = true;
    },
    loadingHeld: () => held.length > 0,
    loadOneStep: () => held.splice(0).forEach((start) => start()),
    finishLoading: () => {
      holding = false;
      held.splice(0).forEach((start) => start());
    },
    drawn: () => figures.toSorted((left, right) => left.army - right.army),
  };
}

const standing = (army: number, hex: Hex) => at(army, getWorldPositionForHex(hex));

const place = (index: number): Hex => ({ col: index % 10, row: Math.floor(index / 10) });

it("draws an army that moved while the map was loading where the chain says it stands, once", async () => {
  const map = openMap();
  map.arrive(101, { col: 1, row: 1 });
  map.holdLoading();
  const looking = map.look();
  await vi.waitFor(() => expect(map.loadingHeld()).toBe(true));

  map.move(101, { col: 2, row: 1 });
  map.loadOneStep();
  await vi.waitFor(() => expect(map.loadingHeld()).toBe(true));
  map.move(101, { col: 3, row: 2 });
  map.finishLoading();
  await looking;
  await map.settle();

  expect(map.drawn()).toEqual([standing(101, { col: 3, row: 2 })]);
});

it("draws each of a hundred armies once as they come and move, and none that left", async () => {
  const map = openMap();
  const armies = Array.from({ length: 100 }, (_, index) => index + 101);
  armies.slice(0, 50).forEach((id) => map.arrive(id, place(id - 101)));
  map.holdLoading();
  const looking = map.look();
  await vi.waitFor(() => expect(map.loadingHeld()).toBe(true));
  armies.slice(50).forEach((id) => map.arrive(id, place(id - 101)));
  map.finishLoading();
  await looking;
  await map.settle();
  expect(map.drawn()).toEqual(armies.map((id) => standing(id, place(id - 101))));

  const moved = armies.filter((id) => id % 3 === 0);
  const gone = armies.filter((id) => id % 3 === 1);
  const beyond = (id: number) => ({ col: place(id - 101).col, row: place(id - 101).row + 12 });
  for (const id of moved) map.move(id, beyond(id));
  for (const id of gone) map.go(id);
  await map.settle();
  const left = armies.filter((id) => !gone.includes(id));
  expect(map.drawn()).toEqual(left.map((id) => standing(id, id % 3 === 0 ? beyond(id) : place(id - 101))));

  left.forEach((id) => map.go(id));
  await map.settle();
  expect(map.drawn()).toEqual([]);
});

it("draws the armies where the player looks: far across the map, and home again", async () => {
  const map = openMap();
  const near = { col: 2, row: 3 };
  const far = { col: 122, row: 123 };
  map.arrive(101, near);
  map.arrive(102, far);
  await map.look();
  await map.settle();
  expect(map.drawn()).toEqual([standing(101, near)]);

  await map.look(FAR_VIEW);
  await map.settle();
  expect(map.drawn()).toEqual([standing(102, far)]);

  await map.look();
  await map.settle();
  expect(map.drawn()).toEqual([standing(101, near)]);
});
