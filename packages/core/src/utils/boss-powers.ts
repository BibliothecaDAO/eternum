import type { VeilBossKind } from "@bibliothecadao/types";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeRingConstants as rules } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { NativeFactStore, ReadKeys } from "../client/native-fact-store";

export const BOSS_POWER_MODELS = ["VeilBoss", "PowerEffects"] as const;

export interface BossPower {
  kind: VeilBossKind;
  points: number;
}

/** What a side brings to an exchange: its power, what earlier hits left on it, and whether it is an army. */
export interface Stance {
  power?: BossPower;
  charm: number;
  shield: bigint;
  hitsInARow: number;
  army: boolean;
}

export interface Fighter {
  id: bigint;
  slot: number;
  army: boolean;
}

export const NO_STANCE: Stance = { charm: 0, shield: 0n, hitsInARow: 0, army: false };

const BPS = 10_000;

const pointsOf = (power: BossPower | undefined, kind: VeilBossKind): number =>
  power?.kind === kind ? power.points : 0;

export const strengthBps = ({ power, charm, hitsInARow }: Stance): number => {
  const inferno = pointsOf(power, "Wyvern") * rules.INFERNO_BPS_PER_POINT * hitsInARow;
  return Math.floor(((BPS + inferno) * (BPS - charm * rules.CHARM_BPS_PER_POINT)) / BPS);
};

export function takeHit(count: bigint, shield: bigint, dealt: bigint, by: Stance): { lost: bigint; shield: bigint } {
  const left = shield > dealt ? shield - dealt : 0n;
  const through = dealt - (shield - left);
  const lost = through < count ? through : count;
  const execution = pointsOf(by.power, "Basilisk") * rules.EXECUTION_BPS_PER_POINT;
  const executed = execution !== 0 && lost !== 0n && lost * BigInt(BPS) >= count * BigInt(BPS - execution);
  return { lost: executed ? count : lost, shield: left };
}

export const staminaDrained = (stance: Stance, by: Stance): bigint =>
  stance.army ? BigInt(pointsOf(by.power, "Kappa") * rules.DRAIN_STAMINA_PER_POINT) : 0n;

export function stanceAfter(
  stance: Stance,
  foe: Stance,
  exchange: { shield: bigint; struck: boolean; hit: boolean; foeLives: boolean },
): Stance {
  const inARow = pointsOf(stance.power, "Wyvern") > 0 && exchange.hit ? stance.hitsInARow + 1 : stance.hitsInARow;
  return {
    ...stance,
    shield: exchange.shield,
    charm: exchange.struck ? Math.max(stance.charm, pointsOf(foe.power, "Kitsune")) : stance.charm,
    hitsInARow: exchange.foeLives ? Math.min(inARow, rules.INFERNO_STEPS) : 0,
  };
}

export const sameStance = (left: Stance, right: Stance): boolean =>
  left.charm === right.charm && left.shield === right.shield && left.hitsInARow === right.hitsInARow;

export const venomLoss = (points: number): bigint =>
  BigInt(points * rules.VENOM_TROOPS_PER_POINT) * RESOURCE_PRECISION_BIGINT;

export const powerEffects = (
  store: Pick<NativeFactStore, "get">,
  gameId: number,
  { id, slot }: Pick<Fighter, "id" | "slot">,
): NativeRows["PowerEffects"] | undefined => store.get("PowerEffects", { game_id: gameId, entity_id: id, slot });

export const armyVenom = (
  store: Pick<NativeFactStore, "get">,
  { game_id, explorer_id }: ReadKeys<"ExplorerTroops">,
): NativeRows["PowerEffects"] | undefined => {
  const effects = powerEffects(store, game_id, { id: BigInt(explorer_id), slot: 0 });
  return effects && effects.venom > 0 ? effects : undefined;
};

/** Deep poison and Venom take troops by the tick; an army under either has fewer troops than its row says. */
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
    charm: effects?.charm ?? 0,
    shield: effects?.shield ?? 0n,
    hitsInARow: effects?.inferno_foe === foe.id ? effects.inferno_hits : 0,
    army: fighter.army,
  };
}
