import { expeditionRegionSquare, insideExpeditionRegion, readExpeditionRules } from "@bibliothecadao/eternum";
import { BiomeType, getHexesWithinRadius } from "@bibliothecadao/types";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { revealedTile, spireScenario } from "./spire-scenario";

const EDGE_ARMY_KEY = "0x1ed0";

export const regionEdgeScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const rules = readExpeditionRules(store, 1)!;
  const site = spire.opensOn;
  const edge = {
    col: Math.floor(site.col / rules.spacing) * rules.spacing + expeditionRegionSquare(rules.spacing).first,
    row: site.row,
  };
  const army = store.entityOccupancy(1, SPIRE_ARMY)!;
  const seen = [edge, ...getHexesWithinRadius(edge.col, edge.row, 4)]
    .filter((hex) => insideExpeditionRegion(rules, site, { ...hex, alt: false }))
    .filter((hex) => !store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }));
  store.applyFacts([
    ...seen.map((hex, index) => revealedTile(`0x1ed1${index.toString(16)}`, hex, BiomeType.Grassland)),
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", army)!, value: null },
    { model: "TileOccupancy", key: EDGE_ARMY_KEY, value: wire({ ...army, ...edge }) },
  ] as never);
  return { ...spire, opensOn: edge };
};
