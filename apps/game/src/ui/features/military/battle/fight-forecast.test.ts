import { displayPlayerName, type FightForecast } from "@bibliothecadao/eternum";
import { describe, expect, it } from "vitest";
import { combatTitle, describeFightCost, wholeTroops } from "./fight-forecast";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

const troops = (whole: number) => ({ count: BigInt(whole) * RESOURCE_PRECISION_BIGINT }) as never;

const unpowered = { charm: 0, shield: 0n, hitsInARow: 0, army: true };

type FoughtForecast = Exclude<FightForecast, { outcome: "refused" }>;

const fight = (overrides: Partial<FoughtForecast>): FightForecast => ({
  outcome: "wins",
  exchanges: 2,
  firstExchange: { attackerLoss: 250n * RESOURCE_PRECISION_BIGINT, defenderLoss: 600n * RESOURCE_PRECISION_BIGINT },
  attackerLoss: 420n * RESOURCE_PRECISION_BIGINT,
  defenderLoss: 1_100n * RESOURCE_PRECISION_BIGINT,
  staminaSpent: 60n,
  attacker: troops(1_078),
  defender: troops(0),
  attackerStance: unpowered,
  defenderStance: unpowered,
  ...overrides,
});

describe("combatTitle", () => {
  it("names the two sides in full", () => {
    expect(combatTitle("djizus", "Stolsli of the North")).toBe("djizus vs Stolsli of the North");
    expect(combatTitle("djizus", displayPlayerName("0x0", null))).toBe("djizus vs The Vanguard");
    expect(combatTitle(null, "Stolsli")).toBe("Your army vs Stolsli");
  });

  it("names only the attacker before the target is known, and never the fight's outcome", () => {
    expect(combatTitle("djizus", null)).toBe("djizus");
  });
});

describe("describeFightCost", () => {
  it("counts a finished fight's exchanges and stamina, whoever wins", () => {
    expect(describeFightCost(fight({}))).toBe("2 exchanges · 60 stamina");
    expect(describeFightCost(fight({ outcome: "loses", exchanges: 1, staminaSpent: 30n }))).toBe(
      "1 exchange · 30 stamina",
    );
  });

  it("says when the fight stops before it is decided, by stamina or by cooldown", () => {
    expect(describeFightCost(fight({ outcome: "stalls", exchanges: 5, defender: troops(300) }))).toBe(
      words.fight.outOfStaminaAfter(5),
    );
    expect(
      describeFightCost(fight({ outcome: "stalls", exchanges: 1, stoppedBy: "cooldown", staminaSpent: 30n })),
    ).toBe(words.fight.oneAttackThenCooldown(words.fight.staminaCost(30n)));
  });

  it("has nothing to say when the first attack cannot be made", () => {
    expect(describeFightCost({ outcome: "refused", refusal: "insufficient-stamina" })).toBeNull();
  });
});

it("counts whole troops as the contract does", () => {
  expect(wholeTroops(1_999_999_999n)).toBe(1);
});
