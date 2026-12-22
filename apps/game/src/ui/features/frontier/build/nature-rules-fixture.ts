import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

export const natureRulesFact = () => ({
  model: "NatureRules",
  key: "0x5ed",
  value: { game_id: 1, ...release.definition.structures.nature_rules.Some },
});
