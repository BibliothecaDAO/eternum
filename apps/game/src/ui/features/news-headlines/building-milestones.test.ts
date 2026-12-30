import { BuildingType, buildingName } from "@bibliothecadao/types";
import { afterEach, expect, it } from "vitest";

import { disposeGameSyncSession } from "@/sync/active-game-client";
import { installBlitzBase } from "@/testing/frontier/blitz-base-fixture";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { createBuildingMilestones } from "./building-milestones";

const TOP = BuildingType.ResourceAdamantine;
const top = (structure: bigint) => ({ structure_id: structure, category: TOP });

const installBlitzGame = () => installBlitzBase(installLabGame("blitz", false), {});

afterEach(() => disposeGameSyncSession());

it("fires once per structure for the top of a raised line, including a second structure", () => {
  installBlitzGame();
  const observe = createBuildingMilestones([]);
  expect(observe(top(10n), true)).toBe(buildingName(TOP, false));
  expect(observe(top(10n), true)).toBeNull();
  expect(observe({ ...top(10n), category: BuildingType.ResourceHartwood }, true)).toBeNull();
  expect(observe(top(20n), true)).toBe(buildingName(TOP, false));
});

it("marks snapshot and replay buildings seen without firing", () => {
  installBlitzGame();
  const observe = createBuildingMilestones([top(10n)]);
  expect(observe(top(10n), true)).toBeNull();
  expect(observe(top(20n), false)).toBeNull();
  expect(observe(top(20n), true)).toBeNull();
  expect(observe(top(30n), true)).toBe(buildingName(TOP, false));
});

it("ignores the levels below the top, and every building where nothing is raised", () => {
  installBlitzGame();
  const observe = createBuildingMilestones([]);
  expect(observe({ structure_id: 1n, category: BuildingType.ResourceCopper }, true)).toBeNull();
  expect(observe({ structure_id: 1n, category: BuildingType.ResourceColdIron }, true)).toBeNull();
  installLabGame("frontier", false);
  expect(createBuildingMilestones([])(top(2n), true)).toBeNull();
});
