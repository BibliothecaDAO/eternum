import { StructureType } from "@bibliothecadao/types";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { entityHomeNamespace } from "../../utils/entity-home";
import { expeditionDepth, mapDayIndexOf, siteReward, readExpeditionRules } from "../../utils/expeditions";
import { BOON_MODELS, readBoonPercent } from "./boons";
import { readOptionalSeasonRow } from "./season-rows";

export const SITE_EFFECT_MODELS = [
  ...BOON_MODELS,
  "GameRegistry",
  "SliceRules",
  "SettlementRules",
  "Structure",
  "ExpeditionSite",
  "Guard",
  "PowerEffects",
  "RingRules",
] as const;

const SURFACE_DEPTH = 0;

function readPayPercent(
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
): NativeFactResult<{ percent: number }> {
  const calendar = readExpeditionRules(store, site.game_id);
  if (!calendar) return { unknown: "MISSING_EXPEDITION_RULES" };
  if (expeditionDepth(calendar, { y: site.row }) !== SURFACE_DEPTH) return { known: { percent: 100 } };
  const rules = readOptionalSeasonRow(store, "BoonRules", { game_id: site.game_id });
  if (!rules.known) return rules;
  if (!rules.known.row) return { known: { percent: 100 } };
  const namespace = entityHomeNamespace(site.entity_id);
  const home = [...store.inGame("Structure", site.game_id)].find(
    (row) => row.base.category === StructureType.Realm && entityHomeNamespace(row.entity_id) === namespace,
  )?.entity_id;
  if (home === undefined) return { unknown: "MISSING_SITE_HOME" };
  return readBoonPercent(store, site.game_id, home, mapDayIndexOf(calendar, site.row), "Hunter");
}

/** Current numeric payout before the attacking army's relics; clear receipts retain the final credited award. */
export function readSiteReward(
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
): NativeFactResult<{ reward: Exclude<ReturnType<typeof siteReward>, undefined> }> {
  const pay = readPayPercent(store, site);
  if (!pay.known) return pay;
  const base = siteReward(store, site);
  if (base === undefined) return { unknown: "MISSING_SITE_GUARD_OR_RING_RULES" };
  return {
    known: { reward: base && { ...base, amount: (base.amount * BigInt(pay.known.percent)) / 100n } },
  };
}
