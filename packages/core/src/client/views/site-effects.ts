import { StructureType } from "@bibliothecadao/types";
import type { NativeFactResult, NativeFactStore } from "../native-fact-store";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { entityHomeNamespace } from "../../utils/entity-home";
import { DEEP_DEPTH, expeditionDepth, mapDayIndexOf, siteReward, readExpeditionRules } from "../../utils/expeditions";
import { BOON_MODELS, readBoonPercent } from "./boons";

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

export interface SiteEffects {
  foePercent: number;
  payPercent: number;
}

export function readSiteEffects(
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
): NativeFactResult<SiteEffects> {
  const calendar = readExpeditionRules(store, site.game_id);
  if (!calendar) return { unknown: "MISSING_EXPEDITION_RULES" };
  const depth = expeditionDepth(calendar, { y: site.row });
  if (depth === DEEP_DEPTH) return { known: { foePercent: 100, payPercent: 100 } };
  const namespace = entityHomeNamespace(site.entity_id);
  const home = [...store.inGame("Structure", site.game_id)].find(
    (row) => row.base.category === StructureType.Realm && entityHomeNamespace(row.entity_id) === namespace,
  )?.entity_id;
  if (home === undefined) return { unknown: "MISSING_SITE_HOME" };
  const day = mapDayIndexOf(calendar, site.row);
  const foes = readBoonPercent(store, site.game_id, home, day, "Warrior");
  if (!foes.known) return foes;
  if (depth !== SURFACE_DEPTH) return { known: { foePercent: foes.known.percent, payPercent: 100 } };
  const pay = readBoonPercent(store, site.game_id, home, day, "Hunter");
  if (!pay.known) return pay;
  return { known: { foePercent: foes.known.percent, payPercent: pay.known.percent } };
}

/** Current numeric payout before the attacking army's relics; clear receipts retain the final credited award. */
export function readSiteReward(
  store: NativeFactStore,
  site: NativeRows["ExpeditionSite"],
): NativeFactResult<{ reward: Exclude<ReturnType<typeof siteReward>, undefined> }> {
  const effects = readSiteEffects(store, site);
  if (!effects.known) return effects;
  const base = siteReward(store, site);
  if (base === undefined) return { unknown: "MISSING_SITE_GUARD_OR_RING_RULES" };
  return {
    known: { reward: base && { ...base, amount: (base.amount * BigInt(effects.known.payPercent)) / 100n } },
  };
}
