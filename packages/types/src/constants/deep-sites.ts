import { message } from "../words/language";
import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";

export const deepSites = [
  {
    id: nativeRuleConstants.DEEP_FOUNDATION,
    get name() {
      return message("deepSite.foundation");
    },
    key: "foundation",
    family: "foundation",
  },
  {
    id: nativeRuleConstants.DEEP_CORE,
    get name() {
      return message("deepSite.core");
    },
    key: "core",
    family: "core",
  },
  {
    id: nativeRuleConstants.DEEP_MINE,
    get name() {
      return message("deepSite.mine");
    },
    key: "mine",
    family: "mine",
  },
  {
    id: nativeRuleConstants.DEEP_ALTAR,
    get name() {
      return message("deepSite.altar");
    },
    key: "altar",
    family: "altar",
  },
  {
    id: nativeRuleConstants.DEEP_RICH_CORE,
    get name() {
      return message("deepSite.richCore");
    },
    key: "richCore",
    family: "core",
  },
  {
    id: nativeRuleConstants.DEEP_RICH_MINE,
    get name() {
      return message("deepSite.richMine");
    },
    key: "richMine",
    family: "mine",
  },
  {
    id: nativeRuleConstants.DEEP_ALTAR_TRAVELLER,
    get name() {
      return message("deepSite.travellerAltar");
    },
    key: "travellerAltar",
    family: "altar",
  },
  {
    id: nativeRuleConstants.DEEP_ALTAR_HUNTER,
    get name() {
      return message("deepSite.hunterAltar");
    },
    key: "hunterAltar",
    family: "altar",
  },
  {
    id: nativeRuleConstants.DEEP_ALTAR_WORKER,
    get name() {
      return message("deepSite.workerAltar");
    },
    key: "workerAltar",
    family: "altar",
  },
  {
    id: nativeRuleConstants.DEEP_ALTAR_WARRIOR,
    get name() {
      return message("deepSite.warriorAltar");
    },
    key: "warriorAltar",
    family: "altar",
  },
] as const;

export type DeepSiteFamily = (typeof deepSites)[number]["family"];
