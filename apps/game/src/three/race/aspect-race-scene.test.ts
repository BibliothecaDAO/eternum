import { DirectionalLight } from "three";
import { beforeEach, expect, it, vi } from "vitest";

import type { RaceWorld } from "./aspect-race-scene";
import type { RaceTowerEntry } from "./aspect-race-world";

vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() });
  vi.stubGlobal("navigator", { userAgent: "vitest", getBattery: async () => ({ charging: false }) });
});

const FINISH = 10_000;
const tower = (height: number): RaceTowerEntry[] => [{ aspectId: 1, height, finished: false }];

const raceWithStillShadows = async () => {
  const { HyperstructureModel } = await import("@/three/structures/hyperstructure-model");
  const { advanceRaceWorld, standTowers } = await import("./aspect-race-scene");
  const sun = new DirectionalLight();
  sun.shadow.autoUpdate = false;
  const world = {
    sun,
    hyperstructures: new HyperstructureModel(4),
    towerHeights: [0, 0, 0, 0],
    terrain: { update: () => {} },
    entries: [],
  } as unknown as RaceWorld;
  const drawnAgain = () => {
    const retaken = sun.shadow.needsUpdate;
    sun.shadow.needsUpdate = false;
    return retaken;
  };
  return {
    stand: (entries: RaceTowerEntry[]) => standTowers(world, entries, FINISH),
    advance: (seconds: number) => advanceRaceWorld(world, seconds),
    drawnAgain,
  };
};

it("takes the shadows again when towers arrive after the first picture", async () => {
  const race = await raceWithStillShadows();
  race.stand([]);
  race.drawnAgain();
  race.stand(tower(1_500));
  expect(race.drawnAgain()).toBe(true);
});

it("takes the shadows again for as long as a tower rises, then leaves them still", async () => {
  const race = await raceWithStillShadows();
  race.stand(tower(1_500));
  race.drawnAgain();
  race.advance(0.1);
  expect(race.drawnAgain()).toBe(false);
  race.stand(tower(6_000));
  race.drawnAgain();
  race.advance(0.1);
  expect(race.drawnAgain()).toBe(true);
  race.advance(600);
  race.drawnAgain();
  race.advance(0.1);
  expect(race.drawnAgain()).toBe(false);
});
