import {
  collectionGain,
  isPlace,
  placeGrowth,
  placeLiking,
  placesAround,
  placesGain,
  type PlaceRules,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getProducedResource, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import outputVectors from "../../../../../../contracts/l3/world-native/tests/fixtures/building-output.txt?raw";
import boardVectors from "../../../../../../contracts/l3/world-native/tests/fixtures/place-boards.txt?raw";
import { nonEmpty } from "@/testing/non-empty";
import { buildingOutput } from "./building-output";

const { structures, resources } = release.definition;
const PET_BPS = structures.pet_rules.Some.kind_strengths_bps[0]!;
const rules: PlaceRules = {
  ...structures.place_rules.Some,
  gains: structures.nature_rules.Some.gains,
  pets: structures.pet_rules.Some,
  fishStrengths: structures.fish_rules.Some.strengths_bps,
};

const realm = { game_id: 1, base: { category: 1 } } as Pick<NativeRows["Structure"], "game_id" | "base">;
const store = {
  require: (model: string, key: { resource_type?: number }) => {
    if (model === "BoardRules")
      return { ...structures.board.Some, workshop_rate: BigInt(structures.board.Some.workshop_rate) };
    const rule = resources.resources.find(({ resource_type }) => resource_type === key.resource_type)!;
    return { ...rule, realm_rate: BigInt(rule.realm_rate) };
  },
} as unknown as Pick<NativeFactStore, "require">;

const readVectors = <Case>(vectors: string, readCase: (next: () => number) => Case): Case[] => {
  const values = vectors.trim().split("\n").map(Number);
  let at = 0;
  const next = () => values[at++]!;
  const cases = Array.from({ length: next() }, () => readCase(next));
  expect(at).toBe(values.length);
  return cases;
};

const listOf = <Item>(next: () => number, read: () => Item): Item[] => Array.from({ length: next() }, read);

it("gives each building the output the contract gives it, on the vectors both read", () => {
  const cases = readVectors(outputVectors, (next) => {
    const [building, level, collectionBps] = [next(), next(), next()];
    const around = listOf(next, () => ({ near: listOf(next, next), far: listOf(next, next) }));
    return { building, level, collectionBps, around, rate: next() };
  });
  for (const { building, level, collectionBps, around, rate } of nonEmpty(cases)) {
    const placeGains = around.map((places) => placesGain(rules, places));
    expect(buildingOutput(store, realm, building, { level, collectionBps, placeGains }).total).toBe(
      rate / RESOURCE_PRECISION,
    );
  }
});

it("gives each place its spot and each building its output on whole boards, as the contract does", () => {
  const boards = readVectors(boardVectors, (next) => ({
    radius: next() + 1,
    kinds: next(),
    plots: listOf(next, () => ({
      category: next(),
      col: next(),
      row: next(),
      spot: next(),
      fill: next(),
      grown: next(),
      rate: next(),
    })),
  }));
  for (const { radius, kinds, plots } of nonEmpty(boards)) {
    const pets = plots.flatMap(({ col, row, fill }) =>
      Array.from({ length: fill / PET_BPS }, () => ({
        id: 1n,
        kind: 1,
        looks: 0n,
        strengthBps: PET_BPS,
        col,
        row,
      })),
    );
    const board = { radius, plots, pets, fish: [] };
    const collectionBps = collectionGain(rules, (1n << BigInt(kinds)) - 1n);
    for (const { spot, grown, rate, category, col, row } of nonEmpty(plots)) {
      const plot = { category, col, row };
      if (isPlace(rules, category)) {
        expect(Math.max(0, placeLiking(rules, board, plot))).toBe(spot);
        expect(placeGrowth(rules, board, plot)).toBe(grown);
      }
      if (rate === 0) continue;
      expect(getProducedResource(plot.category)).toBeDefined();
      const placeGains = placesAround(rules, board, plot).map((around) => placesGain(rules, around));
      expect(buildingOutput(store, realm, plot.category, { level: 0, collectionBps, placeGains }).total).toBe(
        rate / RESOURCE_PRECISION,
      );
    }
  }
});
