import { describe, expect, it } from "vitest";
import { oathBit } from "@bibliothecadao/eternum";
import {
  NativeFactStore,
  nativeOathConstants as oaths,
  nativeRuleConstants as rules,
} from "@bibliothecadao/eternum/game-client";
import { formatGain, formatPercent, orders, RESOURCE_PRECISION, TroopTier, TroopType } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { gameRegistryRow } from "../../../../../../../packages/core/src/test-support/game-registry";
import {
  DEEP_RULES,
  deepRingRates,
  deepRingRows,
} from "../../../../../../../packages/core/src/test-support/deep-rules";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";

import { nonEmpty } from "@/testing/non-empty";
import { readPickEffectBase } from "../pick-effect-text";
import { combatMarkOf } from "../sites/combat-mark";
import { heroText, oathEffectDescription, oathName, oathRule, oathStatBadge } from "./oath-details";

const RULES = release.definition.rules;
const TROOPS = [TroopType.Knight, TroopType.Archer, TroopType.Paladin] as const;
const NAMED_OATHS = orders.filter((order) => order.orderId > 0 && order.orderId <= 16).map((order) => order.orderId);

const store = new NativeFactStore();
store.applyFacts([
  { model: "GameRegistry", key: "0x3", value: gameRegistryRow() },
  { model: "SliceRules", key: "0x1", value: { ...RULES, game_id: 1 } },
  { model: "DeepRules", key: "0x2", value: { ...DEEP_RULES, game_id: 1 } },
  ...deepRingRows(1).map((value, index) => ({ model: "DeepRing", key: `0x3${index}`, value })),
] as never);

const baseOf = (category: TroopType, held = 0) =>
  readPickEffectBase(store, 1, { category, tier: TroopTier.T1, staminaLevel: 0, oaths: held });
const card = (oath: number, category: TroopType, held = 0) => oathStatBadge(oath, baseOf(category, held));

const knightMax = RULES.troop_stamina_config.stamina_knight_max;
const reveal = RULES.troop_stamina_config.stamina_explore_stamina_cost;
const attack = RULES.troop_stamina_config.stamina_attack_req;
const deepLoss = Number(deepRingRates(1, 2).poison) / RESOURCE_PRECISION;
const vitriolReduced = Math.max(0, deepLoss - oaths.VITRIOL_TROOPS_PER_TICK);
const baseStaminaPerSecond =
  RULES.troop_stamina_config.stamina_gain_per_tick / RULES.tick_config.armies_tick_in_seconds;
const enlightenmentPercent = Math.round((oaths.ENLIGHTENMENT_REGEN_STAMINA / 3600 / baseStaminaPerSecond) * 100);

it("reads Enlightenment as the same share of the game's regen at any clock scale", () => {
  const scale = 12;
  const fast = new NativeFactStore();
  fast.applyFacts([
    { model: "GameRegistry", key: "0x3", value: gameRegistryRow({ clock_scale: scale }) },
    {
      model: "SliceRules",
      key: "0x1",
      value: {
        ...RULES,
        game_id: 1,
        tick_config: {
          ...RULES.tick_config,
          armies_tick_in_seconds: RULES.tick_config.armies_tick_in_seconds / scale,
        },
      },
    },
  ] as never);
  for (const held of [0, oathBit(oaths.ENLIGHTENMENT)]) {
    const army = { category: TroopType.Knight, tier: TroopTier.T1, staminaLevel: 0, oaths: held };
    expect(oathStatBadge(oaths.ENLIGHTENMENT, readPickEffectBase(fast, 1, army)).hero).toBe(
      formatPercent(enlightenmentPercent / 100, { signed: true }),
    );
  }
});

const percent = (value: number) => formatPercent(value / 100);
const signed = (value: number) => formatPercent(value / 100, { signed: true });
const inReadingOrder = (text: string, figures: readonly string[]) => {
  let from = 0;
  for (const figure of figures) {
    const at = text.indexOf(figure, from);
    if (at === -1) return false;
    from = at + figure.length;
  }
  return true;
};

const CONDITIONS: Record<number, string> = {
  [oaths.VITRIOL]: words.pickEffect.deepPoison,
  [oaths.PROTECTION]: words.pickEffect.damageTakenGuarding,
  [oaths.DETECTION]: words.pickEffect.detectionUnit,
  [oaths.TITANS]: words.pickEffect.titansMaxGain,
  [oaths.ENLIGHTENMENT]: words.pickEffect.oathStaminaRegen,
  [oaths.SKILL]: percent(oaths.SKILL_EXECUTION_PERCENT),
  [oaths.FURY]: words.pickEffect.furyRefund,
  [oaths.TWINS]: words.pickEffect.twinsDamage,
  [oaths.PERFECTION]: words.pickEffect.siteRewardsNoLoss,
};

const FIGURES: Record<number, readonly string[]> = {
  [oaths.VITRIOL]: [String(deepLoss), String(vitriolReduced)],
  [oaths.POWER]: [signed(oaths.POWER_DAMAGE_PERCENT)],
  [oaths.GIANTS]: [signed(-oaths.GIANTS_REDUCTION_PERCENT)],
  [oaths.PROTECTION]: [signed(-oaths.PROTECTION_REDUCTION_PERCENT)],
  [oaths.REFLECTION]: [percent(rules.WELL_REFILL_PERCENT), percent(oaths.REFLECTION_WELL_PERCENT)],
  [oaths.DETECTION]: [String(oaths.DETECTION_EMPTY_REVEAL_LIMIT)],
  [oaths.BRILLIANCE]: [signed(oaths.BRILLIANCE_PAY_PERCENT - 100)],
  [oaths.RAGE]: [signed(oaths.RAGE_PAY_PERCENT - 100)],
  [oaths.ANGER]: [String(attack), String(attack - oaths.ANGER_ATTACK_DISCOUNT)],
  [oaths.TITANS]: [formatGain(oaths.TITANS_STAMINA), String(knightMax), String(knightMax + oaths.TITANS_STAMINA)],
  [oaths.ENLIGHTENMENT]: [signed(enlightenmentPercent)],
  [oaths.FOX]: [String(reveal), String(Math.floor((reveal * (100 - oaths.FOX_REVEAL_DISCOUNT_PERCENT)) / 100))],
  [oaths.SKILL]: [signed(oaths.SKILL_DAMAGE_PERCENT)],
  [oaths.FURY]: [formatGain(Math.floor((attack * oaths.FURY_REFUND_PERCENT) / 100))],
  [oaths.TWINS]: [signed(oaths.TWINS_DAMAGE_PERCENT)],
  [oaths.PERFECTION]: [signed(oaths.PERFECTION_PAY_PERCENT - 100)],
};

const RULE_FIGURES: Record<number, readonly string[]> = {
  [oaths.GIANTS]: [percent(oaths.GIANTS_REDUCTION_PERCENT)],
  [oaths.PERFECTION]: [percent(oaths.PERFECTION_PAY_PERCENT - 100)],
  [oaths.RAGE]: [percent(oaths.RAGE_PAY_PERCENT - 100)],
  [oaths.FOX]: [percent(oaths.FOX_REVEAL_DISCOUNT_PERCENT)],
  [oaths.TWINS]: [percent(oaths.TWINS_DAMAGE_PERCENT)],
  [oaths.FURY]: [percent(oaths.FURY_REFUND_PERCENT)],
  [oaths.REFLECTION]: [percent(oaths.REFLECTION_WELL_PERCENT), percent(rules.WELL_REFILL_PERCENT)],
  [oaths.DETECTION]: [String(oaths.DETECTION_EMPTY_REVEAL_LIMIT)],
  [oaths.SKILL]: [percent(oaths.SKILL_EXECUTION_PERCENT), percent(oaths.SKILL_DAMAGE_PERCENT)],
  [oaths.BRILLIANCE]: [percent(oaths.BRILLIANCE_PAY_PERCENT - 100)],
  [oaths.PROTECTION]: [percent(oaths.PROTECTION_REDUCTION_PERCENT)],
  [oaths.POWER]: [percent(oaths.POWER_DAMAGE_PERCENT), oathName(oaths.TWINS)],
  [oaths.TITANS]: [String(oaths.TITANS_STAMINA), String(oaths.TITANS_STAMINA)],
  [oaths.VITRIOL]: [String(oaths.VITRIOL_TROOPS_PER_TICK)],
  [oaths.ANGER]: [String(oaths.ANGER_ATTACK_DISCOUNT)],
  [oaths.ENLIGHTENMENT]: [String(oaths.ENLIGHTENMENT_REGEN_STAMINA / 60)],
};

describe("how an Oath works", () => {
  it("states every Oath's rule with the contract's own figures in reading order, and no two rules read alike", () => {
    expect(new Set(NAMED_OATHS).size).toBe(16);
    for (const oath of nonEmpty(NAMED_OATHS)) {
      const rule = oathRule(oath);
      expect(RULE_FIGURES[oath], oathName(oath)).not.toBeUndefined();
      expect(inReadingOrder(rule, RULE_FIGURES[oath]!), `${oathName(oath)}: ${rule}`).toBe(true);
      expect(rule).not.toContain("\u2014");
    }
    expect(new Set(NAMED_OATHS.map(oathRule)).size).toBe(NAMED_OATHS.length);
  });

  it("refuses an Oath it has no rule for", () => {
    expect(() => oathRule(0)).toThrow("Unknown Oath 0");
  });
});

describe("an Oath's card", () => {
  it("states the condition of each Oath that has one, for every troop type", () => {
    for (const [oath, condition] of nonEmpty(Object.entries(CONDITIONS)))
      for (const category of nonEmpty(TROOPS))
        expect(card(Number(oath), category).unit, `${oathName(Number(oath))} for ${category}`).toContain(condition);
  });

  it("shows each Oath's own compact figures with no em-dashes, and no two Oaths read alike", () => {
    for (const oath of nonEmpty(NAMED_OATHS)) {
      const badge = card(oath, TroopType.Knight);
      const description = oathEffectDescription(oath, baseOf(TroopType.Knight));
      expect(heroText(badge.hero).length, oathName(oath)).toBeGreaterThan(0);
      expect(FIGURES[oath], oathName(oath)).not.toBeUndefined();
      expect(inReadingOrder(description, FIGURES[oath]!), oathName(oath)).toBe(true);
      expect(description).not.toContain("\u2014");
      expect(description).toBe(description.trim());
    }
    const texts = NAMED_OATHS.map((oath) => oathEffectDescription(oath, baseOf(TroopType.Knight)));
    expect(new Set(texts).size).toBe(NAMED_OATHS.length);
  });

  it("reads this army's own figures: a Scout's reveal, the Knight's maximum, the cost Anger leaves Fury", () => {
    expect(heroText(card(oaths.FOX, TroopType.Knight).hero)).toBe(
      `${reveal} → ${Math.floor((reveal * (100 - oaths.FOX_REVEAL_DISCOUNT_PERCENT)) / 100)}`,
    );
    expect(heroText(card(oaths.FOX, TroopType.Paladin).hero)).toBe(
      `${rules.SCOUT_EXPLORE_STAMINA} → ${Math.floor((rules.SCOUT_EXPLORE_STAMINA * (100 - oaths.FOX_REVEAL_DISCOUNT_PERCENT)) / 100)}`,
    );
    const titans = card(oaths.TITANS, TroopType.Knight).unit;
    for (const figure of [knightMax, knightMax + oaths.TITANS_STAMINA]) expect(titans).toContain(String(figure));
    expect(heroText(card(oaths.ANGER, TroopType.Knight).hero)).toBe(
      `${attack} → ${attack - oaths.ANGER_ATTACK_DISCOUNT}`,
    );
    expect(heroText(card(oaths.FURY, TroopType.Knight).hero)).toBe(
      `+${Math.floor((attack * oaths.FURY_REFUND_PERCENT) / 100)}`,
    );
    expect(heroText(card(oaths.FURY, TroopType.Knight, oathBit(oaths.ANGER)).hero)).toBe(
      `+${Math.floor(((attack - oaths.ANGER_ATTACK_DISCOUNT) * oaths.FURY_REFUND_PERCENT) / 100)}`,
    );
    expect(heroText(card(oaths.VITRIOL, TroopType.Knight).hero)).toBe(`${deepLoss} → ${vitriolReduced}`);
    expect(heroText(card(oaths.ENLIGHTENMENT, TroopType.Knight).hero)).toBe(signed(enlightenmentPercent));
    expect(card(oaths.ENLIGHTENMENT, TroopType.Knight).unit).toBe(words.pickEffect.oathStaminaRegen);
    expect(heroText(card(oaths.DETECTION, TroopType.Knight).hero)).toBe(
      words.pickEffect.detectionHero(String(oaths.DETECTION_EMPTY_REVEAL_LIMIT)),
    );
  });

  it("marks a combat Oath with the army's own class: Blade for Knights and Scouts, Bow for Archers", () => {
    for (const oath of [oaths.POWER, oaths.SKILL, oaths.TWINS])
      expect(TROOPS.map((category) => card(oath, category).icon)).toEqual(
        TROOPS.map((category) => combatMarkOf(category).icon),
      );
    expect(combatMarkOf(TroopType.Archer).icon).not.toBe(combatMarkOf(TroopType.Knight).icon);
  });

  it("says in its tooltip exactly what the card says", () => {
    const { hero, unit } = card(oaths.SKILL, TroopType.Knight);
    expect(oathEffectDescription(oaths.SKILL, baseOf(TroopType.Knight))).toBe(`${heroText(hero)} ${unit}`);
    const detection = card(oaths.DETECTION, TroopType.Knight);
    expect(oathEffectDescription(oaths.DETECTION, baseOf(TroopType.Knight))).toBe(
      `${heroText(detection.hero)} ${detection.unit}`,
    );
    expect(() => oathStatBadge(17, baseOf(TroopType.Knight))).toThrow();
  });
});
