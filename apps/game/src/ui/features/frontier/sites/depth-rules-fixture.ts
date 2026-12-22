import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const { depths, rings } = release.definition.settlement;

export const depthRulesFact = (depth: number) => ({
  model: "DepthRules" as const,
  key: `0x90${depth}`,
  value: { ...depths[depth]!, game_id: 1, depth },
});

export const RING_GUARDS = rings.guards.flatMap((layer, depth) =>
  layer.map(({ troops }, ring) => ({ depth, ring: ring + 1, troops })),
);
