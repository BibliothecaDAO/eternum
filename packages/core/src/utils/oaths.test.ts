import { orders, TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeOathConstants as oaths } from "../../../../contracts/l3/world-native/schema/balance.gen";
import {
  chooseOath,
  isOathSlotRerolled,
  oathCards,
  oathRerollIndex,
  rerollOath,
  supportsPerSlotOathReroll,
} from "./oaths";

const pick = oaths.POWER - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);
const progress: NativeRows["ArmyProgress"] = {
  game_id: 1,
  explorer_id: 1n,
  logistics: 0,
  oath_slots: 1,
  oaths: 0,
  oath_pick: pick,
};

describe("Oath picks", () => {
  it("uses the existing Order ids for every named Oath", () => {
    const names = orders
      .filter(({ orderId }) => orderId !== 0)
      .map(({ orderName }) => {
        const entry = Object.entries(oaths).find(([name]) => name === orderName.toUpperCase());
        if (!entry) throw new Error(`Missing native Oath ${orderName}`);
        return entry;
      });
    expect(names).toHaveLength(orders.length - 1);
    for (const [name, id] of names) {
      expect(orders.find(({ orderId }) => orderId === id)?.orderName.toUpperCase()).toBe(name);
    }
  });
  it("reads the three cards of a pick from the one bag of sixteen, a repeated card as one fewer", () => {
    expect(oathCards(pick)).toEqual([oaths.POWER, oaths.FOX, oaths.RAGE]);
    expect(oathCards(oaths.SKILL - 1 + ((oaths.POWER - 1) << 4) + ((oaths.GIANTS - 1) << 8))).toEqual([
      oaths.SKILL,
      oaths.POWER,
      oaths.GIANTS,
    ]);
    expect(oathCards(oaths.SKILL - 1 + ((oaths.FOX - 1) << 4) + ((oaths.FOX - 1) << 8))).toEqual([
      oaths.SKILL,
      oaths.FOX,
    ]);
    expect(oathCards(0)).toEqual([]);
  });
  it("takes, replaces and declines without changing capacity or logistics", () => {
    const chosen = chooseOath(progress, pick, oaths.POWER, null);
    expect(chosen).toEqual({ ...progress, oaths: 1 << (oaths.POWER - 1), oath_pick: 0 });
    const next = { ...chosen, oath_pick: pick };
    expect(() => chooseOath(next, pick, oaths.FOX, null)).toThrow("replace");
    expect(chooseOath(next, pick, oaths.FOX, oaths.POWER)).toEqual({ ...chosen, oaths: 1 << (oaths.FOX - 1) });
    expect(chooseOath(next, pick, null, null)).toEqual(chosen);
    expect(() => chooseOath(chosen, pick, oaths.FOX, null)).toThrow("changed");
    expect(() => chooseOath(progress, pick, oaths.GIANTS, null)).toThrow("not offered");
    expect(() => chooseOath(progress, pick, oaths.FOX, oaths.POWER)).toThrow("Empty");
  });
  it("redraws one card a pick before release 34, and each card slot independently from release 34", () => {
    const bit = (oath: number) => 1 << (oath - 1);
    expect(supportsPerSlotOathReroll(undefined)).toBe(false);
    expect(supportsPerSlotOathReroll(33)).toBe(false);
    expect(supportsPerSlotOathReroll(34)).toBe(true);

    const legacy = rerollOath(progress, pick, 1, oaths.SKILL, false);
    expect(legacy.oath_pick).toBe(
      oaths.POWER - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.RAGE - 1) << 8) + oaths.REROLLED,
    );
    expect(oathRerollIndex(legacy.oath_pick, 0, oaths.POWER, false)).toBeNull();
    expect(oathRerollIndex(legacy.oath_pick, 0, oaths.SKILL, false)).toBeNull();
    expect(oathRerollIndex(legacy.oath_pick, 0, oaths.RAGE, false)).toBeNull();
    expect(() => rerollOath(legacy, legacy.oath_pick, 2, oaths.GIANTS, false)).toThrow("not rerollable");

    const afterSlot1 = rerollOath(progress, pick, 1, oaths.SKILL, true);
    expect(afterSlot1.oath_pick).toBe(
      oaths.POWER - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.RAGE - 1) << 8) + (oaths.REROLLED << 1),
    );
    expect(oathCards(afterSlot1.oath_pick)).toEqual([oaths.POWER, oaths.SKILL, oaths.RAGE]);
    expect(isOathSlotRerolled(afterSlot1.oath_pick, 0)).toBe(false);
    expect(isOathSlotRerolled(afterSlot1.oath_pick, 1)).toBe(true);
    expect(isOathSlotRerolled(afterSlot1.oath_pick, 2)).toBe(false);
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.POWER, true)).toBe(0);
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.SKILL, true)).toBeNull();
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.RAGE, true)).toBe(2);
    expect(() => rerollOath(afterSlot1, afterSlot1.oath_pick, 1, oaths.GIANTS, true)).toThrow("not rerollable");

    const afterSlot0 = rerollOath(afterSlot1, afterSlot1.oath_pick, 0, oaths.GIANTS, true);
    expect(afterSlot0.oath_pick).toBe(
      oaths.GIANTS -
        1 +
        ((oaths.SKILL - 1) << 4) +
        ((oaths.RAGE - 1) << 8) +
        (oaths.REROLLED << 0) +
        (oaths.REROLLED << 1),
    );
    expect(oathRerollIndex(afterSlot0.oath_pick, 0, oaths.GIANTS, true)).toBeNull();
    expect(oathRerollIndex(afterSlot0.oath_pick, 0, oaths.SKILL, true)).toBeNull();
    expect(oathRerollIndex(afterSlot0.oath_pick, 0, oaths.RAGE, true)).toBe(2);

    const afterAll = rerollOath(afterSlot0, afterSlot0.oath_pick, 2, oaths.TITANS, true);
    expect(oathCards(afterAll.oath_pick)).toEqual([oaths.GIANTS, oaths.SKILL, oaths.TITANS]);
    expect(oathRerollIndex(afterAll.oath_pick, 0, oaths.GIANTS, true)).toBeNull();
    expect(oathRerollIndex(afterAll.oath_pick, 0, oaths.SKILL, true)).toBeNull();
    expect(oathRerollIndex(afterAll.oath_pick, 0, oaths.TITANS, true)).toBeNull();
    expect(() => rerollOath(afterAll, afterAll.oath_pick, 2, oaths.FURY, true)).toThrow("not rerollable");

    const legacyBitPick = pick + oaths.REROLLED;
    expect(isOathSlotRerolled(legacyBitPick, 0)).toBe(true);
    expect(isOathSlotRerolled(legacyBitPick, 1)).toBe(false);
    expect(isOathSlotRerolled(legacyBitPick, 2)).toBe(false);
    expect(oathRerollIndex(legacyBitPick, 0, oaths.POWER, true)).toBeNull();
    expect(oathRerollIndex(legacyBitPick, 0, oaths.FOX, true)).toBe(1);
    expect(oathRerollIndex(legacyBitPick, 0, oaths.RAGE, true)).toBe(2);

    expect(() => rerollOath(progress, pick, 0, oaths.FOX, true)).toThrow("not drawable");
    expect(() => rerollOath({ ...progress, oaths: bit(oaths.SKILL) }, pick, 0, oaths.SKILL, true)).toThrow(
      "not drawable",
    );
    expect(() => rerollOath(progress, afterSlot1.oath_pick, 0, oaths.GIANTS, true)).toThrow("changed");
    const allButShown = 65535 ^ bit(oaths.POWER) ^ bit(oaths.FOX) ^ bit(oaths.RAGE);
    expect(oathRerollIndex(pick, allButShown, oaths.POWER, true)).toBeNull();
    expect(chooseOath(afterAll, afterAll.oath_pick, oaths.SKILL, null).oaths).toBe(bit(oaths.SKILL));
    expect(() => oathCards(oaths.REROLLED << 3)).toThrow("Invalid");
  });
});

it("matches the native Deep loss vectors for each held set and tick boundary", async () => {
  const { readFileSync } = await import("node:fs");
  const { oathDeepLossPerTick } = await import("./oaths");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-deep-loss.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields.length).toBe(48);
  while (fields.length) {
    const [held, base, , , expectedLoss] = fields.splice(0, 6) as [bigint, bigint, bigint, bigint, bigint, bigint];
    const loss = oathDeepLossPerTick(Number(held), base);
    expect(loss).toBe(expectedLoss);
  }
});

it("matches the native prize vectors for Brilliance and Rage", async () => {
  const { readFileSync } = await import("node:fs");
  const { oathRevealPay, oathSitePay } = await import("./oaths");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-prizes.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields).toHaveLength(72);
  while (fields.length) {
    const [held, , , amount, reveal, site] = fields.splice(0, 6) as [bigint, bigint, bigint, bigint, bigint, bigint];
    expect(oathRevealPay(Number(held), amount)).toBe(reveal);
    expect(oathSitePay(Number(held), amount, false)).toBe(site);
  }
});

it("matches the native stamina vectors for Anger, Titans, Enlightenment and the Fox", async () => {
  const { readFileSync } = await import("node:fs");
  const { oathAttackStamina, oathExploreStamina, oathRegenBonusPerHour, oathStaminaBonus } = await import("./oaths");
  const { staminaAt } = await import("../managers/troop-stamina");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-stamina.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  expect(fields).toHaveLength(112);
  const rules = { stamina_initial: 0, stamina_knight_max: 1_000, stamina_gain_per_tick: 1 } as never;
  while (fields.length) {
    const [held, attackBase, attack, exploreBase, explore, bonus, regen, hour] = fields.splice(0, 8) as number[];
    expect(oathAttackStamina(held!, attackBase!)).toBe(attack);
    expect(oathExploreStamina(held!, exploreBase!)).toBe(explore);
    expect(oathStaminaBonus(held!)).toBe(bonus);
    expect(oathRegenBonusPerHour(held!)).toBe(regen);
    const troops = {
      category: TroopType.Knight,
      tier: TroopTier.T1,
      count: 1n,
      stamina: { amount: 0n, settled_at: 1_000, remainder: 0 },
      boosts: { incr_stamina_regen_percent_num: 0, incr_stamina_regen_seconds_left: 0 },
      battle_cooldown_end: 0,
      staminaMax: 1_000,
      staminaEffects: { until: Infinity, windows: [], bonusPerHour: oathRegenBonusPerHour(held!) },
    } as never;
    expect(staminaAt(troops, 4_600, rules, 120).amount).toBe(BigInt(hour!));
  }
});

it("matches the native fight vectors for Skill, Fury and Perfection", async () => {
  const { readFileSync } = await import("node:fs");
  const { isCleanWin, oathFuryRefund, oathSitePay, oathSkillMultiplier } = await import("./oaths");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-fight.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  expect(fields).toHaveLength(140);
  while (fields.length) {
    const [held, bar, skill, cost, refund, before, after, clean, amount, pay] = fields.splice(0, 10) as bigint[];
    expect(oathSkillMultiplier(Number(held), bar!).mag).toBe(skill);
    expect(oathFuryRefund(Number(held), Number(cost))).toBe(Number(refund));
    expect(isCleanWin(before!, after!)).toBe(clean === 1n);
    expect(oathSitePay(Number(held), amount!, clean === 1n)).toBe(pay);
  }
});

it("matches the native Well refill vectors, with and without Reflection", async () => {
  const { readFileSync } = await import("node:fs");
  const { oathWellStamina } = await import("./oaths");
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/oath-well-stamina.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(Number);
  expect(fields).toHaveLength(120);
  while (fields.length) {
    const [held, maximum, granted] = fields.splice(0, 3) as number[];
    expect(oathWellStamina(held!, maximum!)).toBe(granted);
  }
});
