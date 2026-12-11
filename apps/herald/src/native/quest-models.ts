import type { DAILY_QUEST_MODELS } from "@bibliothecadao/eternum";

export type DailyQuestModel = (typeof DAILY_QUEST_MODELS)[number];
export type QuestRowSelector = "game" | "home" | "entity" | "account" | "bane-game" | "bane-aspect" | "unused";

export const QUEST_MODEL_SELECTOR = {
  GameRegistry: "game",
  SliceRules: "game",
  SettlementRules: "game",
  QuestRules: "game",
  Structure: "entity",
  QuestProgress: "home",
  LaborGrant: "home",
  BaneGrant: "home",
  Seal: "account",
  QuestBoost: "account",
  SettledRealm: "home",
  HomeAspect: "home",
  BaneRules: "bane-game",
  FirstTeamBane: "bane-game",
  WorldBane: "bane-game",
  TeamBane: "bane-aspect",
  BaneProgress: "bane-aspect",
  AspectActivity: "bane-aspect",
  DeepSite: "unused",
  AspectHyperstructure: "unused",
  GarrisonSlot: "unused",
  ArmyDay: "unused",
  PlayerEntry: "unused",
  ExplorerTroops: "unused",
  TileOccupancy: "unused",
  ExpeditionSite: "unused",
} as const satisfies Record<DailyQuestModel, QuestRowSelector>;
