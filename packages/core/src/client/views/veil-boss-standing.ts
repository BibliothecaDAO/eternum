import type { VeilBossKind } from "@bibliothecadao/types";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeRingConstants as rules } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../../contracts/l3/world-native/schema/client.gen";
import type { BossPower } from "../../utils/boss-powers";
import { mapDay } from "../../utils/days";
import type { NativeFactStore } from "../native-fact-store";
import { seasonCalendar } from "./season-calendar";

export const VEIL_BOSS_MODELS = ["VeilBoss", "GameRegistry", "SliceRules"] as const;

const BPS_PER_PERCENT = 100;
const WHOLE_PERCENT = 100;

const POWER_STRENGTH = {
  Hydra: (points) => points * rules.VENOM_TROOPS_PER_POINT,
  Wyvern: (points) => (points * rules.INFERNO_BPS_PER_POINT) / BPS_PER_PERCENT,
  Ammit: (points) => (points * rules.THICK_HIDE_BPS_PER_POINT) / BPS_PER_PERCENT,
  Kappa: (points) => points * rules.DRAIN_STAMINA_PER_POINT,
  Kitsune: (points) => (points * rules.CHARM_BPS_PER_POINT) / BPS_PER_PERCENT,
  Basilisk: (points) => WHOLE_PERCENT - (points * rules.EXECUTION_BPS_PER_POINT) / BPS_PER_PERCENT,
} as const satisfies Record<VeilBossKind, (points: number) => number>;

export const bossPowerStrength = ({ kind, points }: BossPower): number => POWER_STRENGTH[kind](points);

export interface VeilBossWorth {
  points: number;
  troops: number;
  fragments: number;
  power: number;
}

const worthAt = (kind: VeilBossKind, points: number): VeilBossWorth => ({
  points,
  troops: points * rules.VEIL_BOSS_TROOPS_PER_POINT,
  fragments: points,
  power: bossPowerStrength({ kind, points }),
});

export interface VeilBossStanding {
  kind: VeilBossKind;
  siteId: bigint;
  beaten: boolean;
  now: VeilBossWorth;
  most: VeilBossWorth;
  troopsToNextPoint: number | null;
  leavesAt: number;
  tickSeconds: number;
}

export function readVeilBossStanding(
  store: NativeFactStore,
  realm: Pick<NativeRows["Structure"], "game_id" | "entity_id">,
  timestamp: number,
): VeilBossStanding | null {
  const today = mapDay(seasonCalendar(store, realm.game_id), timestamp);
  const boss =
    today && store.get("VeilBoss", { game_id: realm.game_id, structure_id: realm.entity_id, epoch: today.index });
  if (!today || !boss) return null;
  const { kind, points, beaten, site_id: siteId } = boss;
  return {
    kind,
    siteId,
    beaten,
    now: worthAt(kind, points),
    most: worthAt(kind, rules.VEIL_BOSS_POINTS_LIMIT),
    troopsToNextPoint: beaten || points >= rules.VEIL_BOSS_POINTS_LIMIT ? null : troopsMissing(boss.troops_counted),
    leavesAt: today.end,
    tickSeconds: Number(store.require("SliceRules", { game_id: realm.game_id }).tick_config.armies_tick_in_seconds),
  };
}

const troopsMissing = (counted: bigint): number =>
  rules.VEIL_BOSS_TROOPS_PER_POINT - Number(counted / RESOURCE_PRECISION_BIGINT);
