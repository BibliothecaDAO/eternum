import type { StaminaEffects } from "@bibliothecadao/types";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import { dayAtIndex } from "../../utils/days";
import { readExpeditionRules } from "../../utils/expeditions";
import { BOON_MODELS, readBoonWindows } from "./boons";
import { oathRegenBonusPerHour } from "../../utils/oaths";

export const SLOT_MODELS = ["RealmSlot", "TroopSlot", "ArmySlot"] as const;

export const STAMINA_MODELS = [
  ...BOON_MODELS,
  "Structure",
  "GameRegistry",
  "SliceRules",
  "StaminaTierRules",
  "ArmySlotRules",
  "SettlementRules",
  "ArmyDay",
  ...SLOT_MODELS,
  "ArmyProgress",
  "ArmyStamina",
  "ExplorerTroops",
  "TileOccupancy",
  "DeepArmy",
  "PowerEffects",
  "DeepRules",
  "DeepRing",
  "DeepDay",
] as const;

export function readStaminaEffects(
  store: NativeFactStore,
  gameId: number,
  home: number | bigint,
  epoch: bigint,
  from: number,
  depth: number,
  oaths: number,
): NativeFactResult<StaminaEffects> {
  const calendar = readExpeditionRules(store, gameId);
  if (!calendar) return { known: { until: Infinity, windows: [] } };
  const day = dayAtIndex(calendar, Number(epoch));
  const until = day.end;
  const { clock_scale } = store.require("GameRegistry", { game_id: gameId });
  const bonusPerHour = oathRegenBonusPerHour(oaths, clock_scale);
  const bonus = bonusPerHour > 0 ? { bonusPerHour } : {};
  if (depth === 3) return { known: { until, windows: [], ...bonus } };
  const traveller = readBoonWindows(store, gameId, home, "Traveller", from, until);
  if (!traveller.known) return traveller;
  const windows = traveller.known.windows.map(({ percent, start, end }) => ({ start, end, rateBps: percent * 100 }));
  return { known: { until, windows, ...bonus } };
}
