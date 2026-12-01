import { describe, expect, it } from "vitest";
import { oathBit } from "@bibliothecadao/eternum";
import { nativeOathConstants, nativeRuleConstants as rule } from "@bibliothecadao/eternum/game-client";

import { PICK_EFFECT_WORDS, RELIC_WORDS } from "@/ui/design-system/kit/words";

import { RELIC_KINDS } from "@/ui/design-system/domain-icon-meaning";
import { relicCompactStat, relicDuration, relicEffect, relicName, relicSeconds } from "./relic-catalog";

describe("the relic catalog", () => {
  it("names a relic by its tier and kind", () => {
    expect(relicName({ kind: "Blade", rank: 3 })).toBe("Rare Blade");
    expect(relicName({ kind: "Ward", rank: 5 })).toBe("Legendary Ward");
    expect(relicName({ kind: "Antidote", rank: 3 })).toBe("Rare Antidote");
  });

  it("contextualizes each relic kind from the live game base rule to its boosted value", () => {
    expect(rule.RELIC_BLADE_BPS).toBe(1000);
    expect(rule.RELIC_ANTIDOTE_TROOPS_PER_RANK).toBe(10);
    expect(relicEffect({ kind: "Blade", rank: 3 }, { staminaPerSecond: 1 / 120 })).toBe("Damage dealt: 100% → 130%");
    expect(relicEffect({ kind: "Ward", rank: 5 }, { staminaPerSecond: 1 / 120 })).toBe(
      "Damage taken: 100% → 75% (less)",
    );
    expect(relicEffect({ kind: "Plunder", rank: 2 }, { staminaPerSecond: 1 / 120 })).toContain("100% → 140%");
    expect(relicEffect({ kind: "StaminaRegen", rank: 3 }, { staminaPerSecond: 1 / 120 })).toBe(
      `${PICK_EFFECT_WORDS.staminaRegen}: +0.5/min → +0.8/min`,
    );
    expect(relicEffect({ kind: "StaminaRegen", rank: 3 }, { staminaPerSecond: 1 / 20 })).toBe(
      `${PICK_EFFECT_WORDS.staminaRegen}: +3/min → +4.8/min`,
    );
    expect(relicEffect({ kind: "StaminaRegen", rank: 3 }, {})).toBe(`${PICK_EFFECT_WORDS.staminaRegen}: 100% → 160%`);
    expect(relicEffect({ kind: "Antidote", rank: 3 }, { deepLossPerTick: 100 })).toBe("Deep poison: 100 → 70 (less)");
    expect(
      relicEffect(
        { kind: "Antidote", rank: 5 },
        { deepLossPerTick: 50, deepBaseLossPerTick: 100, oaths: oathBit(nativeOathConstants.VITRIOL) },
      ),
    ).toBe("Deep poison: 50 → 0 (less)");
    expect(relicEffect({ kind: "Antidote", rank: 5 }, {})).toBe(PICK_EFFECT_WORDS.deepPoisonTroops(50));
    expect(relicCompactStat({ kind: "Antidote", rank: 3 })).toBe(PICK_EFFECT_WORDS.deepPoisonTroops(30));
  });

  it("works the game's relic seconds a tier: 30 minutes in Season 1, 7.5 at four times the speed", () => {
    expect(relicSeconds({ kind: "Ward", rank: 2 }, { relic_seconds_per_rank: 1_800 })).toBe(3_600);
    expect(relicSeconds({ kind: "Blade", rank: 5 }, { relic_seconds_per_rank: 1_800 })).toBe(9_000);
    expect(relicSeconds({ kind: "Blade", rank: 5 }, { relic_seconds_per_rank: 450 })).toBe(2_250);
    expect(relicDuration({ kind: "Ward", rank: 2 }, { relic_seconds_per_rank: 1_800 })).toBe("1h");
    expect(relicDuration({ kind: "Blade", rank: 5 }, { relic_seconds_per_rank: 1_800 })).toBe("2h 30m");
    expect(relicDuration({ kind: "Blade", rank: 5 }, { relic_seconds_per_rank: 450 })).toBe("38m");
  });

  it("covers all five relic kinds in contract order and never names Far-Eye", () => {
    expect(RELIC_KINDS).toEqual(["Blade", "Ward", "Plunder", "StaminaRegen", "Antidote"]);
    expect(Object.keys(RELIC_WORDS.kinds)).toEqual([...RELIC_KINDS]);
    expect(Object.values(RELIC_WORDS.kinds).join(" ")).not.toMatch(/far.?eye/i);
  });
});
