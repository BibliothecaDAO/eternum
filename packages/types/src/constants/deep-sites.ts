import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";

export const deepSites = [
  { id: nativeRuleConstants.DEEP_FOUNDATION, name: "Hyperstructure archive", key: "foundation", family: "foundation" },
  { id: nativeRuleConstants.DEEP_CORE, name: "Essence core", key: "core", family: "core" },
  { id: nativeRuleConstants.DEEP_MINE, name: "Ethereal mine", key: "mine", family: "mine" },
  { id: nativeRuleConstants.DEEP_ALTAR, name: "Bane altar", key: "altar", family: "altar" },
  { id: nativeRuleConstants.DEEP_RICH_CORE, name: "Rich Essence core", key: "richCore", family: "core" },
  { id: nativeRuleConstants.DEEP_RICH_MINE, name: "Rich Ethereal mine", key: "richMine", family: "mine" },
  {
    id: nativeRuleConstants.DEEP_ALTAR_TRAVELLER,
    name: "Altar of the Traveller",
    key: "travellerAltar",
    family: "altar",
  },
  { id: nativeRuleConstants.DEEP_ALTAR_HUNTER, name: "Altar of the Hunter", key: "hunterAltar", family: "altar" },
  { id: nativeRuleConstants.DEEP_ALTAR_WORKER, name: "Altar of the Worker", key: "workerAltar", family: "altar" },
  { id: nativeRuleConstants.DEEP_ALTAR_WARRIOR, name: "Altar of the Warrior", key: "warriorAltar", family: "altar" },
] as const;

export type DeepSiteFamily = (typeof deepSites)[number]["family"];
