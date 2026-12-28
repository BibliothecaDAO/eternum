import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getProducedResource, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import vectors from "../../../../../../contracts/l3/world-native/tests/fixtures/building-output.txt?raw";
import { nonEmpty } from "@/testing/non-empty";
import { buildingOutput } from "./building-output";

const { structures, resources } = release.definition;
const realm = { game_id: 1, base: { category: 1 } } as Pick<NativeRows["Structure"], "game_id" | "base">;
const store = {
  get: () => structures.place_rules.Some,
  require: (model: string, key: { resource_type?: number }) => {
    if (model === "BoardRules")
      return { ...structures.board.Some, workshop_rate: BigInt(structures.board.Some.workshop_rate) };
    if (model === "NatureRules") return structures.nature_rules.Some;
    const rule = resources.resources.find(({ resource_type }) => resource_type === key.resource_type)!;
    return { ...rule, realm_rate: BigInt(rule.realm_rate) };
  },
} as unknown as Pick<NativeFactStore, "get" | "require">;

const readCases = () => {
  const values = vectors.trim().split("\n").map(Number);
  let at = 0;
  const next = () => values[at++]!;
  const cases = Array.from({ length: next() }, () => {
    const [building, level, count] = [next(), next(), next()];
    const around = Array.from({ length: count }, () => ({ place: next(), near: next(), far: next() }));
    return { building, level, around, rate: next(), played: next() };
  });
  expect(at).toBe(values.length);
  return cases;
};

it("gives each building the output the contract gives it, on the vectors both read", () => {
  for (const { building, level, around, rate, played } of nonEmpty(readCases())) {
    expect(getProducedResource(building)).toBeDefined();
    const { total, perPlay } = buildingOutput(store, realm, building, { level, around });
    expect(total).toBe(rate / RESOURCE_PRECISION);
    expect(perPlay.reduce((sum, play) => sum + play.rate * RESOURCE_PRECISION, 0)).toBeCloseTo(played, 3);
  }
});
