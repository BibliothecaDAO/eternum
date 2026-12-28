import { isPlace, placeLiking, placesAround, placesGain, type PlaceRules } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getProducedResource, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import outputVectors from "../../../../../../contracts/l3/world-native/tests/fixtures/building-output.txt?raw";
import boardVectors from "../../../../../../contracts/l3/world-native/tests/fixtures/place-boards.txt?raw";
import { nonEmpty } from "@/testing/non-empty";
import { buildingOutput } from "./building-output";

const { structures, resources } = release.definition;
const rules: PlaceRules = { ...structures.place_rules.Some, gains: structures.nature_rules.Some.gains };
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
    const [building, level] = [next(), next()];
    const around = listOf(next, () => ({ near: listOf(next, next), far: listOf(next, next) }));
    return { building, level, around, rate: next() };
  });
  for (const { building, level, around, rate } of nonEmpty(cases)) {
    const placeGains = around.map((places) => placesGain(rules, places));
    expect(buildingOutput(store, realm, building, { level, placeGains }).total).toBe(rate / RESOURCE_PRECISION);
  }
});

it("gives each place its spot and each building its output on whole boards, as the contract does", () => {
  const boards = readVectors(boardVectors, (next) => ({
    radius: next() + 1,
    plots: listOf(next, () => ({ category: next(), col: next(), row: next(), spot: next(), rate: next() })),
  }));
  for (const board of nonEmpty(boards))
    for (const { spot, rate, ...plot } of nonEmpty(board.plots)) {
      if (isPlace(rules, plot.category)) expect(Math.max(0, placeLiking(rules, board, plot))).toBe(spot);
      if (rate === 0) continue;
      expect(getProducedResource(plot.category)).toBeDefined();
      const placeGains = placesAround(rules, board, plot).map((around) => placesGain(rules, around));
      expect(buildingOutput(store, realm, plot.category, { level: 0, placeGains }).total).toBe(
        rate / RESOURCE_PRECISION,
      );
    }
});
