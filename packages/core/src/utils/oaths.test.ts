import { orders, TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import { nativeOathConstants as oaths } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { chooseOath, isOathCardSwapped, isOathSlotRerolled, oathCards, oathRerollIndex, rerollOath } from "./oaths";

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
    const chosen = chooseOath(progress, 0, pick, oaths.POWER, null);
    expect(chosen).toEqual({ ...progress, oaths: 1 << (oaths.POWER - 1), oath_pick: 0 });
    const next = { ...chosen, oath_pick: pick };
    expect(() => chooseOath(next, 0, pick, oaths.FOX, null)).toThrow("replace");
    expect(chooseOath(next, 0, pick, oaths.FOX, oaths.POWER)).toEqual({ ...chosen, oaths: 1 << (oaths.FOX - 1) });
    expect(chooseOath(next, 0, pick, null, null)).toEqual(chosen);
    expect(() => chooseOath(chosen, 0, pick, oaths.FOX, null)).toThrow("changed");
    expect(() => chooseOath(progress, 0, pick, oaths.GIANTS, null)).toThrow("not offered");
    expect(() => chooseOath(progress, 0, pick, oaths.FOX, oaths.POWER)).toThrow("Empty");
  });
  it("neither chooses nor redraws an Oath another army of the Realm holds, and still redraws its card", () => {
    const held = 1 << (oaths.POWER - 1);
    expect(() => chooseOath(progress, held, pick, oaths.POWER, null)).toThrow("already held");
    expect(chooseOath(progress, held, pick, oaths.FOX, null).oaths).toBe(1 << (oaths.FOX - 1));
    expect(oathRerollIndex(pick, held, oaths.POWER)).toBe(0);
    expect(oathCards(rerollOath(progress, held, pick, 0, oaths.SKILL).oath_pick)).toEqual([
      oaths.SKILL,
      oaths.FOX,
      oaths.RAGE,
    ]);
    expect(() => rerollOath(progress, 1 << (oaths.SKILL - 1), pick, 0, oaths.SKILL)).toThrow("not drawable");
    const allButPower = 65535 ^ held;
    expect(oathRerollIndex(pick, allButPower, oaths.FOX)).toBeNull();
  });
  it("redraws each card once, flagging it one bit above the Release 33 mark that spends the whole offer", () => {
    const bit = (oath: number) => 1 << (oath - 1);
    const afterSlot1 = rerollOath(progress, 0, pick, 1, oaths.SKILL);
    expect(afterSlot1.oath_pick).toBe(
      oaths.POWER - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.RAGE - 1) << 8) + (oaths.REROLLED << 2),
    );
    expect(oathCards(afterSlot1.oath_pick)).toEqual([oaths.POWER, oaths.SKILL, oaths.RAGE]);
    expect([0, 1, 2].map((index) => isOathSlotRerolled(afterSlot1.oath_pick, index))).toEqual([false, true, false]);
    expect([0, 1, 2].map((index) => isOathCardSwapped(afterSlot1.oath_pick, index))).toEqual([false, true, false]);
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.POWER)).toBe(0);
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.SKILL)).toBeNull();
    expect(oathRerollIndex(afterSlot1.oath_pick, 0, oaths.RAGE)).toBe(2);
    expect(() => rerollOath(afterSlot1, 0, afterSlot1.oath_pick, 1, oaths.GIANTS)).toThrow("not rerollable");

    const afterSlot0 = rerollOath(afterSlot1, 0, afterSlot1.oath_pick, 0, oaths.GIANTS);
    expect(afterSlot0.oath_pick).toBe(
      oaths.GIANTS -
        1 +
        ((oaths.SKILL - 1) << 4) +
        ((oaths.RAGE - 1) << 8) +
        (oaths.REROLLED << 1) +
        (oaths.REROLLED << 2),
    );
    expect(oathRerollIndex(afterSlot0.oath_pick, 0, oaths.GIANTS)).toBeNull();
    expect(oathRerollIndex(afterSlot0.oath_pick, 0, oaths.RAGE)).toBe(2);

    const afterAll = rerollOath(afterSlot0, 0, afterSlot0.oath_pick, 2, oaths.TITANS);
    expect(afterAll.oath_pick).toBe(
      oaths.GIANTS - 1 + ((oaths.SKILL - 1) << 4) + ((oaths.TITANS - 1) << 8) + oaths.REROLLED * 14,
    );
    expect(oathCards(afterAll.oath_pick)).toEqual([oaths.GIANTS, oaths.SKILL, oaths.TITANS]);
    expect([oaths.GIANTS, oaths.SKILL, oaths.TITANS].map((id) => oathRerollIndex(afterAll.oath_pick, 0, id))).toEqual([
      null,
      null,
      null,
    ]);
    expect(() => rerollOath(afterAll, 0, afterAll.oath_pick, 2, oaths.FURY)).toThrow("not rerollable");

    const rerolledUnderReleaseThirtyThree = pick + oaths.REROLLED;
    expect([0, 1, 2].map((index) => isOathSlotRerolled(rerolledUnderReleaseThirtyThree, index))).toEqual([
      true,
      true,
      true,
    ]);
    expect(
      [oaths.POWER, oaths.FOX, oaths.RAGE].map((id) => oathRerollIndex(rerolledUnderReleaseThirtyThree, 0, id)),
    ).toEqual([null, null, null]);
    expect([0, 1, 2].map((index) => isOathCardSwapped(rerolledUnderReleaseThirtyThree, index))).toEqual([
      false,
      false,
      false,
    ]);

    expect(() => rerollOath(progress, 0, pick, 0, oaths.FOX)).toThrow("not drawable");
    expect(() => rerollOath({ ...progress, oaths: bit(oaths.SKILL) }, 0, pick, 0, oaths.SKILL)).toThrow("not drawable");
    expect(() => rerollOath(progress, 0, afterSlot1.oath_pick, 0, oaths.GIANTS)).toThrow("changed");
    const allButShown = 65535 ^ bit(oaths.POWER) ^ bit(oaths.FOX) ^ bit(oaths.RAGE);
    expect(oathRerollIndex(pick, allButShown, oaths.POWER)).toBeNull();
    expect(chooseOath(afterAll, 0, afterAll.oath_pick, oaths.SKILL, null).oaths).toBe(bit(oaths.SKILL));
    expect(oathCards(65535)).toHaveLength(1);
    expect(() => oathCards(oaths.REROLLED << 4)).toThrow("Invalid");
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
    expect(oathRegenBonusPerHour(held!, 1)).toBe(regen);
    const troops = {
      category: TroopType.Knight,
      tier: TroopTier.T1,
      count: 1n,
      stamina: { amount: 0n, settled_at: 1_000, remainder: 0 },
      boosts: { incr_stamina_regen_percent_num: 0, incr_stamina_regen_seconds_left: 0 },
      battle_cooldown_end: 0,
      staminaMax: 1_000,
      staminaEffects: { until: Infinity, windows: [], bonusPerHour: oathRegenBonusPerHour(held!, 1) },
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
