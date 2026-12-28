import { placeRulesFacts } from "@/ui/features/frontier/build/nature-rules-fixture";
import { facesASide } from "@/ui/features/frontier/build/place-gain";
import { readPlaceRules } from "@bibliothecadao/eternum";
import { FRONTIER_BUILDING_TYPES } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { isNaturePlace } from "./nature-joins";

const rows = new Map<string, unknown>(placeRulesFacts().map(({ model, value }) => [model, value]));
const rules = readPlaceRules(
  { get: (model: string) => rows.get(model), require: (model: string) => rows.get(model) } as never,
  1,
);

it("lets a player turn exactly the buildings drawn with a front, and none of the places drawn as land", () => {
  const drawnWithAFront = FRONTIER_BUILDING_TYPES.filter((category) => !isNaturePlace(category));
  expect(FRONTIER_BUILDING_TYPES.filter((category) => facesASide(rules, category))).toEqual(drawnWithAFront);
});
