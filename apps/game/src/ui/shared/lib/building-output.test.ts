import { placesGain } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getNeighborHexes, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import release from "../../../../../../contracts/l3/world-native/schema/release-definition.json";
import outputVectors from "../../../../../../contracts/l3/world-native/tests/fixtures/building-output.txt?raw";
import { nonEmpty } from "@/testing/non-empty";
import { buildingOutput } from "./building-output";

const { structures, resources } = release.definition;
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

it("matches contract output for every producer, housed pet total and adjacent support count", () => {
  const cases = readVectors(outputVectors, (next) => ({
    building: next(),
    place: next(),
    level: next(),
    collectionBps: next(),
    count: next(),
    step: next(),
    rate: next(),
  }));
  for (const { building, place, level, collectionBps, count, step, rate } of nonEmpty(cases)) {
    const rules = {
      rooms: structures.place_rules.Some.rooms,
      petBps: structures.pet_rules.Some.kind_strengths_bps[0]!,
      gains: structures.nature_rules.Some.gains.map((gain) => ({ ...gain, gain_bps: gain.gain_bps + step })),
    };
    const plot = { category: building, col: 10, row: 10 };
    const plots = getNeighborHexes(plot.col, plot.row)
      .slice(0, count)
      .map((hex) => ({ ...hex, category: place }));
    const placeGains = [placesGain(rules, { plots, pets: [] }, plot)];
    expect(buildingOutput(store, realm, building, { level, collectionBps, placeGains }).total).toBe(
      rate / RESOURCE_PRECISION,
    );
  }
});
