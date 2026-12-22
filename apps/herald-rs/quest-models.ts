import type { DAILY_QUEST_MODELS } from "../../packages/core/src/client/views/quests";

type DailyQuestModel = (typeof DAILY_QUEST_MODELS)[number];
type QuestRowSelector = "game" | "home" | "entity" | "account" | "unused";

export const QUEST_MODEL_SELECTOR = {
  GameRegistry: "game",
  SliceRules: "game",
  SettlementRules: "game",
  QuestRules: "game",
  Structure: "entity",
  QuestProgress: "home",
  QuestUpgrade: "home",
  LaborGrant: "home",
  Seal: "account",
  QuestBoost: "account",
  SettledRealm: "home",
  DeepSite: "unused",
  AspectHyperstructure: "unused",
  HomeAspect: "unused",
  GarrisonSlot: "unused",
  ArmyDay: "unused",
  PlayerEntry: "unused",
  ExplorerTroops: "unused",
  TileOccupancy: "unused",
  ExpeditionSite: "unused",
} as const satisfies Record<DailyQuestModel, QuestRowSelector>;
