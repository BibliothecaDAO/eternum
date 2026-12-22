import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const { depths } = release.definition.settlement;

export const depthRulesFact = (depth: number) => ({
  model: "DepthRules" as const,
  key: `0x90${depth}`,
  value: { ...depths[depth]!, game_id: 1, depth },
});
