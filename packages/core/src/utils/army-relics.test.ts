import pickupVectors from "../../../../contracts/l3/world-native/tests/fixtures/relic-pickup.json";
import { describe, expect, it } from "vitest";
import { NativeFactStore } from "../client/native-fact-store";
import { nativeRuleConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { armyRelicsEnabled, collectArmyRelic, staminaRegenBoost, type RelicCollectOutcome } from "./army-relics";
import release from "../../../../contracts/l3/world-native/schema/release-definition.json";

const sliceRules = (day_unit_seconds: number) => ({
  model: "SliceRules" as const,
  key: "0x1",
  value: { ...release.definition.rules, game_id: 1, day_unit_seconds },
});

const storeWith = (facts: readonly object[]) => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: 350 });
  store.applyFacts(facts as never);
  return store;
};

it("armyRelicsEnabled holds to each of its rules", () => {
  const cases: [string, Parameters<typeof armyRelicsEnabled>, unknown][] = [
    ["is true for a day game", [storeWith([sliceRules(3600)]), 1], true],
    ["is false for a game without days", [storeWith([sliceRules(0)]), 1], false],
    ["cannot tell while the game's rules are not held", [storeWith([]), 1], undefined],
  ];
  for (const [rule, input, expected] of cases) {
    expect(armyRelicsEnabled(...input), rule).toEqual(expected);
  }
});

describe("the stamina relic's regeneration boost", () => {
  const army = { game_id: 1, explorer_id: 7n };
  const none = { incr_stamina_regen_percent_num: 0, incr_stamina_regen_seconds_left: 0 };
  const facts = (dayUnit: number, effect: { known: unknown } | { unknown: string }) =>
    ({
      get: (model: string) => (model === "SliceRules" ? { day_unit_seconds: dayUnit } : undefined),
      subscriptionScope: () => ({ known: {} }),
      requireOrAbsent: () => effect,
    }) as never;
  const running = (rank: number, expires_at: bigint) => facts(43_200, { known: { rank, expires_at } });

  it("raises regeneration by the step a level for the seconds the relic still runs, and is not known until the effect is", () => {
    expect(staminaRegenBoost(running(3, 1_000n), army, 400)).toEqual({
      incr_stamina_regen_percent_num: 3 * nativeRuleConstants.STAMINA_REGEN_RELIC_STEP_PERCENT * 100,
      incr_stamina_regen_seconds_left: 600,
    });
    expect(staminaRegenBoost(facts(43_200, { unknown: "INCOMPLETE_SNAPSHOT" }), army, 400)).toBeUndefined();
  });

  it("adds nothing once the relic has run out, without one, or in a game without army relics", () => {
    expect(staminaRegenBoost(running(3, 1_000n), army, 1_000)).toEqual(none);
    expect(staminaRegenBoost(running(0, 0n), army, 400)).toEqual(none);
    expect(staminaRegenBoost(facts(0, { unknown: "unread" }), army, 400)).toEqual(none);
  });
});

describe("collectArmyRelic", () => {
  it("matches all 760 shared cases including the retained or removed effect row", () => {
    const outcomes: Record<string, RelicCollectOutcome> = {
      carried: "Collected",
      merged_carried: "Merged",
      replaced_carried: "Replaced",
      extended_active: "ExtendedActive",
      replaced_active: "ReplacedActive",
    };
    expect(pickupVectors.cases).toHaveLength(760);
    for (const [index, row] of pickupVectors.cases.entries()) {
      const effect =
        row.effect_expires_at === null ? null : { rank: row.effect_rank, expires_at: BigInt(row.effect_expires_at) };
      const active = effect !== null && effect.expires_at > BigInt(row.now);
      const result = collectArmyRelic(row.carried, row.found, effect, BigInt(row.now), row.seconds_per_rank);
      expect(result, `case ${index}`).toMatchObject({
        carriedRank: row.carried_after,
        effect:
          row.effect_expires_at_after === null
            ? null
            : { rank: row.effect_rank_after, expires_at: BigInt(row.effect_expires_at_after) },
        outcome: row.step === "lost" ? (active ? "DiscardedActive" : "Discarded") : outcomes[row.step],
      });
    }
  });
});
