import type { NativeFactStore } from "../client/native-fact-store";
import { div, mul, ONE, unscaled, type Fixed } from "./cubit-fixed";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import {
  nativeOathConstants as oathRules,
  nativeRuleConstants as gameRules,
} from "../../../../contracts/l3/world-native/schema/balance.gen";

export function oathBit(oath: number): number {
  return 1 << (oath - 1);
}

export function heldOaths(mask: number): number[] {
  return Array.from({ length: 16 }, (_, index) => index + 1).filter((id) => holdsOath(mask, id));
}

const OATH_PICK_SLOTS = 3;
const oathSlotRerollBit = (index: number) => oathRules.REROLLED << (index + 1);

export function isOathCardSwapped(pick: number, index: number): boolean {
  return (pick & oathSlotRerollBit(index)) !== 0;
}

export function isOathSlotRerolled(pick: number, index: number): boolean {
  return (pick & oathRules.REROLLED) !== 0 || isOathCardSwapped(pick, index);
}

export function oathCards(pick: number): number[] {
  if (pick === 0) return [];
  if (!Number.isInteger(pick) || pick < 0 || pick >= oathRules.REROLLED << (OATH_PICK_SLOTS + 1))
    throw new Error("Invalid Oath pick");
  return [...new Set([0, 1, 2].map((index) => oathCard(pick, index)))];
}

const oathCard = (pick: number, index: number) => ((pick >> (index * 4)) & 15) + 1;

export function oathRerollIndex(pick: number, oaths: number, oath: number): number | null {
  const index = [0, 1, 2].find((at) => oathCard(pick, at) === oath);
  if (index === undefined) throw new Error("Oath not offered");
  const taken = oathCards(pick).reduce((mask, id) => mask | oathBit(id), oaths);
  const left = 16 - heldOaths(taken).length;
  return left > 0 && !isOathSlotRerolled(pick, index) ? index : null;
}

export function rerollOath(
  progress: NativeRows["ArmyProgress"],
  heldElsewhere: number,
  expected: number,
  index: number,
  oath: number,
) {
  const unavailable = progress.oaths | heldElsewhere;
  if (expected === 0 || progress.oath_pick !== expected) throw new Error("Oath pick changed");
  if (!Number.isInteger(index) || index < 0 || index >= OATH_PICK_SLOTS) throw new Error("Card not rerollable");
  if (oathRerollIndex(expected, unavailable, oathCard(expected, index)) !== index)
    throw new Error("Card not rerollable");
  if (holdsOath(unavailable, oath) || oathCards(expected).includes(oath)) throw new Error("Oath not drawable");
  const scale = 1 << (index * 4);
  const pick = expected - (oathCard(expected, index) - 1) * scale + (oath - 1) * scale + oathSlotRerollBit(index);
  return { ...progress, oath_pick: pick };
}

export function chooseOath(
  progress: NativeRows["ArmyProgress"],
  heldElsewhere: number,
  expected: number,
  oath: number | null,
  replace: number | null,
) {
  if (expected === 0 || progress.oath_pick !== expected) throw new Error("Oath pick changed");
  let oaths = progress.oaths;
  const held = heldOaths(oaths);
  if (oath !== null) {
    if (!oathCards(expected).includes(oath) || held.includes(oath)) throw new Error("Oath not offered");
    if (holdsOath(heldElsewhere, oath)) throw new Error("Oath already held");
    if (held.length === progress.oath_slots) {
      if (replace === null || !held.includes(replace)) throw new Error("Choose an Oath to replace");
      oaths &= ~oathBit(replace);
    } else if (replace !== null) throw new Error("Empty Oath slot available");
    oaths |= oathBit(oath);
  } else if (replace !== null) throw new Error("Decline cannot replace");
  if (heldOaths(oaths).length > progress.oath_slots) throw new Error("Too many Oaths");
  return { ...progress, oaths, oath_pick: 0 };
}

export function oathDeepLossPerTick(oaths: number, base: bigint): bigint {
  if (!holdsOath(oaths, oathRules.VITRIOL)) return base;
  const reduction = BigInt(oathRules.VITRIOL_TROOPS_PER_TICK) * RESOURCE_PRECISION_BIGINT;
  return base > reduction ? base - reduction : 0n;
}

export function oathSkillMultiplier(oaths: number, barAfterCost: bigint): Fixed {
  return holdsOath(oaths, oathRules.SKILL) && barAfterCost < BigInt(oathRules.SKILL_BELOW_STAMINA)
    ? div(unscaled(100 + oathRules.SKILL_DAMAGE_PERCENT), unscaled(100))
    : ONE;
}

export function oathTwinDamage(oaths: number, companionDamage: bigint): bigint {
  if (!holdsOath(oaths, oathRules.TWINS)) return 0n;
  return (
    ((companionDamage * BigInt(oathRules.TWINS_DAMAGE_PERCENT)) / 100n / RESOURCE_PRECISION_BIGINT) *
    RESOURCE_PRECISION_BIGINT
  );
}

export function oathFuryRefund(oaths: number, cost: number): number {
  return holdsOath(oaths, oathRules.FURY) ? Math.floor((cost * oathRules.FURY_REFUND_PERCENT) / 100) : 0;
}

export function oathAttackStamina(oaths: number, base: number): number {
  return holdsOath(oaths, oathRules.ANGER) ? Math.min(base, oathRules.ANGER_ATTACK_STAMINA) : base;
}

export function oathStaminaBonus(oaths: number): number {
  return holdsOath(oaths, oathRules.TITANS) ? oathRules.TITANS_STAMINA : 0;
}

export function oathRegenBonusPerHour(oaths: number, clockScale: number): number {
  return holdsOath(oaths, oathRules.ENLIGHTENMENT) ? oathRules.ENLIGHTENMENT_REGEN_STAMINA * clockScale : 0;
}

export function oathWellStamina(oaths: number, maximum: number): number {
  const percent = holdsOath(oaths, oathRules.REFLECTION)
    ? oathRules.REFLECTION_WELL_PERCENT
    : gameRules.WELL_REFILL_PERCENT;
  return Math.floor((maximum * percent) / 100);
}

export function oathExploreStamina(oaths: number, base: number): number {
  return holdsOath(oaths, oathRules.FOX)
    ? Math.floor((base * (100 - oathRules.FOX_REVEAL_DISCOUNT_PERCENT)) / 100)
    : base;
}

export function oathRevealPay(oaths: number, amount: bigint): bigint {
  return holdsOath(oaths, oathRules.BRILLIANCE) ? (amount * BigInt(oathRules.BRILLIANCE_PAY_PERCENT)) / 100n : amount;
}

export function isCleanWin(before: bigint, after: bigint): boolean {
  return (before - after) * 100n < before * BigInt(oathRules.PERFECTION_LOSS_PERCENT);
}

export function oathSitePay(oaths: number, amount: bigint, clean: boolean): bigint {
  const raged = holdsOath(oaths, oathRules.RAGE) ? (amount * BigInt(oathRules.RAGE_PAY_PERCENT)) / 100n : amount;
  return clean && holdsOath(oaths, oathRules.PERFECTION)
    ? (raged * BigInt(oathRules.PERFECTION_PAY_PERCENT)) / 100n
    : raged;
}

type ArmyKey = { game_id: number; explorer_id: bigint | number };

function oathProgress(store: NativeFactStore, key: ArmyKey): NativeRows["ArmyProgress"] | null {
  if (store.require("SliceRules", { game_id: key.game_id }).day_unit_seconds === 0) return null;
  return store.require("ArmyProgress", key);
}

export const armyOaths = (store: NativeFactStore, key: ArmyKey): number => oathProgress(store, key)?.oaths ?? 0;

export const hasOpenOathPick = (store: NativeFactStore, key: ArmyKey): boolean =>
  (oathProgress(store, key)?.oath_pick ?? 0) !== 0;

export function oathDamageMultiplier(attacker: number, defender: number, guarding: boolean): Fixed {
  let multiplier = ONE;
  if (holdsOath(attacker, oathRules.POWER))
    multiplier = mul(multiplier, div(unscaled(100 + oathRules.POWER_DAMAGE_PERCENT), unscaled(100)));
  if (holdsOath(defender, oathRules.GIANTS))
    multiplier = mul(multiplier, div(unscaled(100 - oathRules.GIANTS_REDUCTION_PERCENT), unscaled(100)));
  if (guarding && holdsOath(defender, oathRules.PROTECTION))
    multiplier = mul(multiplier, div(unscaled(100 - oathRules.PROTECTION_REDUCTION_PERCENT), unscaled(100)));
  return multiplier;
}

export function holdsOath(oaths: number, oath: number): boolean {
  return (oaths & oathBit(oath)) !== 0;
}
