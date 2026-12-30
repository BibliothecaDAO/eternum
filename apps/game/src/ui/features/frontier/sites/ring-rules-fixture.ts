import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const { rules } = release.definition.settlement.rings;

export const ringRulesFacts = () =>
  rules.flatMap((rings, layer) =>
    rings.map((row, index) => ({
      model: "RingRules" as const,
      key: `0x90${layer}${index + 1}`,
      value: { ...row, game_id: 1, layer, ring: index + 1 },
    })),
  );
