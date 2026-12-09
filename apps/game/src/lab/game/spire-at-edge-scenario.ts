import { getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import type { LabScenario } from "@/testing/frontier/facts";
import { exploreTile } from "../../lab/game/actions-scenario";
import { castlePriced } from "../../lab/game/realm-scenario";
import { discoveredSpireScenario } from "../../lab/game/spire-scenario";

const REVEALED_SIDES = 3;

export const spireAtEdgeScenario = (): LabScenario => {
  const scenario = discoveredSpireScenario(({ col, row }) => getNeighborHexes(col, row).slice(0, REVEALED_SIDES));
  scenario.store.applyFacts(castlePriced() as never);
  return {
    ...scenario,
    answer: (command, chain, now) => (command.kind === "Explore" ? exploreTile : scenario.answer)(command, chain, now),
  };
};

export const spireTwoRingsScenario = (): LabScenario =>
  discoveredSpireScenario(({ col, row }) => getHexesWithinRadius(col, row, 2));
