import type { VeilBossKind } from "@bibliothecadao/types";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeRingConstants as rules } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { gameReleaseReached } from "./game-release";
import { nativeReleaseConstants, type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore, ReadKeys } from "../client/native-fact-store";

export const BOSS_POWER_MODELS = ["VeilBoss", "PowerEffects", "GameRelease"] as const;

export interface BossPower {
  kind: VeilBossKind;
  points: number;
}

export interface Stance {
  power?: BossPower;
  shield: bigint;
  hitsInARow: number;
}

export interface Fighter {
  id: bigint;
  slot: number;
  army: boolean;
}

export const NO_STANCE: Stance = { shield: 0n, hitsInARow: 0 };

const BPS = 10_000;

const pointsOf = (power: BossPower | undefined, kind: VeilBossKind): number =>
  power?.kind === kind ? power.points : 0;

export const strengthBps = ({ power, hitsInARow }: Stance, hits = 0): number => {
  const inferno =
    pointsOf(power, "Wyvern") * rules.INFERNO_BPS_PER_POINT * Math.min(rules.INFERNO_STEPS, hitsInARow + hits);
  return BPS + inferno;
};

export const gazeBps = ({ power }: Stance) => pointsOf(power, "Basilisk") * rules.GAZE_BPS_PER_POINT;

const portion = (count: bigint, bps: number, rounding = 0n) =>
  (((count / RESOURCE_PRECISION_BIGINT) * BigInt(bps) + rounding) / BigInt(BPS)) * RESOURCE_PRECISION_BIGINT;

export const venomDamage = (count: bigint, { power }: Stance) =>
  portion(count, pointsOf(power, "Hydra") * rules.VENOM_BPS_PER_POINT);

export const riptide = (count: bigint, { power }: Stance) =>
  portion(count, pointsOf(power, "Kappa") * rules.RIPTIDE_BPS_PER_POINT, 5000n);

export const reflected = (damage: bigint, { power }: Stance) =>
  portion(damage, pointsOf(power, "Kitsune") * rules.CHARM_BPS_PER_POINT);

export const ambushDamage = (count: bigint) => portion(count, rules.AMBUSH_PERCENT * 100, 5000n);

export function takeHit(count: bigint, shield: bigint, dealt: bigint): { lost: bigint; shield: bigint } {
  const left = shield > dealt ? shield - dealt : 0n;
  const through = dealt - (shield - left);
  const lost = through < count ? through : count;
  return { lost, shield: left };
}

export function stanceAfter(stance: Stance, exchange: { shield: bigint; hit: boolean; foeLives: boolean }): Stance {
  const inARow = pointsOf(stance.power, "Wyvern") > 0 && exchange.hit ? stance.hitsInARow + 1 : stance.hitsInARow;
  return {
    ...stance,
    shield: exchange.shield,
    hitsInARow: exchange.foeLives ? Math.min(inARow, rules.INFERNO_STEPS) : 0,
  };
}

export const sameStance = (left: Stance, right: Stance): boolean =>
  left.shield === right.shield && left.hitsInARow === right.hitsInARow;

export const venomLoss = (points: number): bigint => BigInt(points) * RESOURCE_PRECISION_BIGINT;

type CombatEffects = Pick<
  NativeRows["PowerEffects"],
  "shield" | "inferno_foe" | "inferno_hits" | "venom" | "venom_tick"
>;

export const powerEffects = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  { id, slot }: Pick<Fighter, "id" | "slot">,
): CombatEffects | undefined => {
  const effects = store.get("PowerEffects", { game_id: gameId, entity_id: id, slot });
  if (!effects) return undefined;
  const { shield, inferno_foe, inferno_hits, venom, venom_tick } = effects;
  const retired = venom > 0 && gameReleaseReached(store, gameId, nativeReleaseConstants.FIGHT_POWERS_RELEASE);
  return { shield, inferno_foe, inferno_hits, venom: retired ? 0 : venom, venom_tick: retired ? 0n : venom_tick };
};

export const armyVenom = (
  store: Pick<NativeFactStore, "get">,
  { game_id, explorer_id }: ReadKeys<"ExplorerTroops">,
): CombatEffects | undefined => {
  const effects = powerEffects(store, game_id, { id: BigInt(explorer_id), slot: 0 });
  return effects && effects.venom > 0 ? effects : undefined;
};

export const isPoisoned = (store: Pick<NativeFactStore, "get">, key: ReadKeys<"ExplorerTroops">): boolean =>
  store.get("DeepArmy", key) !== undefined || armyVenom(store, key) !== undefined;

export function guardAfterVenom(
  store: Pick<NativeFactStore, "get" | "require">,
  guard: Pick<NativeRows["Guard"], "game_id" | "structure_id" | "slot">,
  count: bigint,
  timestamp: number,
): bigint {
  const effects = powerEffects(store, guard.game_id, { id: guard.structure_id, slot: guard.slot });
  if (!effects || effects.venom === 0) return count;
  const interval = Number(store.require("SliceRules", { game_id: guard.game_id }).tick_config.armies_tick_in_seconds);
  const elapsed = BigInt(Math.floor(timestamp / interval)) - effects.venom_tick;
  if (elapsed <= 0n) return count;
  const left = count - elapsed * venomLoss(effects.venom);
  const last = count < RESOURCE_PRECISION_BIGINT ? count : RESOURCE_PRECISION_BIGINT;
  return left > last ? left : last;
}

export function fightStances(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  attacker: Fighter,
  defender: Fighter,
): { attackerStance: Stance; defenderStance: Stance } {
  const attackerBoss = bossMet(store, gameId, attacker);
  const defenderBoss = bossMet(store, gameId, defender);
  return {
    attackerStance: stanceOf(store, gameId, attacker, defender, attackerBoss, defenderBoss),
    defenderStance: stanceOf(store, gameId, defender, attacker, defenderBoss, attackerBoss),
  };
}

function bossMet(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  { id, army }: Fighter,
): NativeRows["VeilBoss"] | undefined {
  if (!army) return undefined;
  const key = { game_id: gameId, explorer_id: id };
  const home = store.get("ExplorerTroops", key)?.owner;
  const day = store.get("ArmyDay", key)?.day;
  if (home === undefined || day === undefined) return undefined;
  return store.get("VeilBoss", { game_id: gameId, structure_id: home, epoch: day });
}

function stanceOf(
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  fighter: Fighter,
  foe: Fighter,
  ownBoss: NativeRows["VeilBoss"] | undefined,
  foeBoss: NativeRows["VeilBoss"] | undefined,
): Stance {
  const boss = fighter.army
    ? ownBoss?.beaten && ownBoss
    : foeBoss && !foeBoss.beaten && foeBoss.site_id === fighter.id && foeBoss;
  const effects = powerEffects(store, gameId, fighter);
  return {
    ...(boss ? { power: { kind: boss.kind, points: boss.points } } : {}),
    shield: effects?.shield ?? 0n,
    hitsInARow: effects?.inferno_foe === foe.id ? effects.inferno_hits : 0,
  };
}
