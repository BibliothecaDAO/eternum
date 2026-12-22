import { readFileSync } from "node:fs";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getProducedResource, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { buildingOutput } from "./building-output";

const { structures, resources } = release.definition;
const realm = { game_id: 1, base: { category: 1 } } as Pick<NativeRows["Structure"], "game_id" | "base">;
const store = {
  require: (model: string, key: { resource_type?: number }) => {
    if (model === "BoardRules")
      return { ...structures.board.Some, workshop_rate: BigInt(structures.board.Some.workshop_rate) };
    if (model === "NatureRules") return structures.nature_rules.Some;
    const rule = resources.resources.find(({ resource_type }) => resource_type === key.resource_type)!;
    return { ...rule, realm_rate: BigInt(rule.realm_rate) };
  },
} as unknown as Pick<NativeFactStore, "require">;

const readCases = () => {
  const values = readFileSync(
    new URL("../../../../../../contracts/l3/world-native/tests/fixtures/building-output.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split("\n")
    .map(Number);
  let at = 0;
  const next = () => values[at++]!;
  const cases = Array.from({ length: next() }, () => {
    const [building, level, count] = [next(), next(), next()];
    return { building, level, places: Array.from({ length: count }, next), rate: next() };
  });
  expect(at).toBe(values.length);
  return cases;
};

it("gives each building the output the contract gives it, on the vectors both read", () => {
  const cases = readCases();
  expect(cases.length).toBeGreaterThan(0);
  for (const { building, level, places, rate } of cases) {
    expect(getProducedResource(building)).toBeDefined();
    expect(buildingOutput(store, realm, building, { level, touching: places }).total).toBe(rate / RESOURCE_PRECISION);
  }
});
