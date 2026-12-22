import { expeditionDepth, isInTheDark, readExpeditionRules } from "@bibliothecadao/eternum";
import { getDirectionBetweenAdjacentHexes, getNeighborHexes } from "@bibliothecadao/types";
import { expect, it } from "vitest";
import { chainOf } from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { mapRingsScenario } from "./map-rings-scenario";

it.each([0, 1, 2] as const)("stands layer %i's army in the Dark, where a reveal closes the tile it left", (depth) => {
  const scenario = mapRingsScenario(depth);
  const chain = chainOf(scenario);
  const rules = readExpeditionRules(chain, 1)!;
  const left = chain.entityOccupancy(1, SPIRE_ARMY)!;
  const isRevealed = (hex: { col: number; row: number }) =>
    BigInt(chain.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row })?.data ?? 0) > 0n;
  expect([expeditionDepth(rules, { y: left.row }), isInTheDark(rules, left), isRevealed(left)]).toEqual([
    depth,
    true,
    true,
  ]);
  const next = getNeighborHexes(left.col, left.row).find((hex) => !isRevealed(hex) && isInTheDark(rules, hex))!;
  const command = {
    kind: "Explore",
    fields: { explorer_id: String(SPIRE_ARMY), direction: getDirectionBetweenAdjacentHexes(left, next) },
    span: [],
  };
  const answered = scenario.answer(command as never, chain, scenario.startsAt);
  chain.applyFacts(answered.filter(({ model }) => model !== "StoryEvent") as never);
  expect([isRevealed(left), isRevealed(next)]).toEqual([false, true]);
  expect([...chain.rows("ExpeditionDark")].map(({ opened }) => opened)).toEqual([1]);
});
