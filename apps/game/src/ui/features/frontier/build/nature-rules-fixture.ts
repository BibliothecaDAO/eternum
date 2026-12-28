import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

const { nature_rules, place_rules, pet_rules, fish_rules } = release.definition.structures;

export const placeRulesFacts = () => [
  { model: "NatureRules", key: "0x5ed", value: { game_id: 1, ...nature_rules.Some } },
  { model: "PlaceRules", key: "0x5ee", value: { game_id: 1, ...place_rules.Some } },
  { model: "PetRules", key: "0x5ef", value: { game_id: 1, ...pet_rules.Some } },
  { model: "FishRules", key: "0x5f0", value: { game_id: 1, ...fish_rules.Some } },
];
