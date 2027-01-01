import { ActionType, configManager, type OrderRefusal } from "@bibliothecadao/eternum";
import type { AmbushRisk } from "@bibliothecadao/eternum/expeditions";
import { afterEach, describe, expect, it, vi } from "vitest";

import { shortfallLine, staminaShortfall } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { orderFood, orderTip, type Short } from "./order-tip";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

const step = (actionType: ActionType, staminaCost?: number) => ({ hex: { col: 0, row: 0 }, actionType, staminaCost });
type Path = ReturnType<typeof step>[];
const tip = (
  path: Path | undefined,
  more: Partial<{
    explored: boolean;
    refusal: OrderRefusal;
    short: Short;
    food: { wheat: number; fish: number };
    byRealm: boolean;
    merges: boolean;
    guardGrowth: number;
    ambush: AmbushRisk;
    site: Parameters<typeof orderTip>[0]["site"];
  }> = {},
) =>
  orderTip({
    path,
    exploreStamina: 21,
    food: { wheat: 0, fish: 0 },
    explored: true,
    refusal: undefined,
    short: undefined,
    site: undefined,
    byRealm: false,
    ...more,
  });
const line = (...args: Parameters<typeof tip>) => tip(...args)?.line ?? null;
const cost = (...args: Parameters<typeof tip>) => tip(...args)?.cost ?? null;

describe("what a right-click on a tile does, said before the click", () => {
  it("names the order alone: no gesture, no description, no payoff", () => {
    expect(line([step(ActionType.Move), step(ActionType.Explore)])).toBe("Explore");
    expect(line([step(ActionType.Move), step(ActionType.Move, 1), step(ActionType.Move, 1)])).toBe("Move");
    expect(line([step(ActionType.Move), step(ActionType.Attack, 30)])).toBe("Attack");
    expect(line([step(ActionType.Move), step(ActionType.Help)])).toBe(words.troopTransfer.send);
    expect(line([step(ActionType.Move), step(ActionType.Help)], { merges: true })).toBe(words.transferTroops.title);
    expect(line([step(ActionType.Move), step(ActionType.EnterDepth)])).toBe(words.spire.order);
  });

  it("names the realm's Help on its army beside it a reinforcement, priced on its sheet", () => {
    const help = [step(ActionType.Move), step(ActionType.Help)];
    expect(tip(help, { byRealm: true })).toEqual({ line: "Reinforce", cost: null });
  });

  it("names the realm's deploy on a tile beside it, priced on its sheet", () => {
    const deploy = [step(ActionType.Move), step(ActionType.CreateArmy)];
    expect(tip(deploy, { byRealm: true })).toEqual({ line: words.deployWord, cost: null });
  });

  it("puts what the order costs on one compact line under it, rounded as every charge reads, and none when it costs nothing", () => {
    const explore = [step(ActionType.Move), step(ActionType.Explore)];
    expect(cost(explore, { food: { wheat: 100, fish: 0 } })).toBe("21 stamina · 100 wheat");
    expect(cost(explore, { food: { wheat: 28.15, fish: 0 } })).toBe("21 stamina · 28 wheat");
    // QA's small-army hovers (qa-fresh-chain-frontier-1 #7): no decimal in a charge.
    expect(cost(explore, { food: { wheat: 1.2, fish: 0 } })).toBe("21 stamina · 1 wheat");
    expect(cost(explore, { food: { wheat: 0.05, fish: 0 } })).toBe("21 stamina · <1 wheat");
    expect(cost(explore, { food: { wheat: 30, fish: 30 } })).toBe("21 stamina · 30 wheat · 30 fish");
    expect(cost([step(ActionType.Move), step(ActionType.Move, 1), step(ActionType.Move, 1)])).toBe("2 stamina");
    expect(cost([step(ActionType.Move), step(ActionType.Move, 1)], { food: { wheat: 0, fish: 0.03 } })).toBe(
      "1 stamina · <1 fish",
    );
    expect(cost([step(ActionType.Move), step(ActionType.Attack, 30)])).toBe("30 stamina");
    expect(cost([step(ActionType.Move), step(ActionType.Help)])).toBeNull();
  });

  it("adds how much larger the next guards are to an explore in the Dark alone, once they have grown", () => {
    const explore = [step(ActionType.Move), step(ActionType.Explore)];
    expect(cost(explore, { guardGrowth: 15 })).toBe(`21 stamina · ${words.guardsLarger(15)}`);
    expect(cost(explore, { guardGrowth: 0 })).toBe("21 stamina");
    expect(cost([step(ActionType.Move), step(ActionType.Move, 1)], { guardGrowth: 15 })).toBe("1 stamina");
  });

  it.each([
    { low: 360, high: 440, wipe: "none" },
    { low: 360, high: 400, wipe: "possible" },
    { low: 300, high: 300, wipe: "certain" },
  ] as const)("warns before an explore alone with $wipe wipe risk", (ambush) => {
    expect(tip([step(ActionType.Move), step(ActionType.Explore)], { ambush })?.warning).toBe(words.ambush(ambush));
    expect(tip([step(ActionType.Move), step(ActionType.Explore)])?.warning).toBeUndefined();
    expect(tip([step(ActionType.Move), step(ActionType.Move, 1)], { ambush })?.warning).toBeUndefined();
  });

  it("says why the planner gave no order, in its own reason", () => {
    const stamina = { reason: "stamina", need: 21 } as const;
    expect(line(undefined, { refusal: stamina, short: { held: 9, wait: 130 } })).toBe(staminaShortfall(9, 21, 130));
    expect(line(undefined, { refusal: stamina })).toBe(staminaShortfall(undefined, 21));
    const reasons = ["off-limits", "no-attack", "allied", "no-transfer", "occupied", "too-far"] as const;
    const lines = reasons.map((reason) => line(undefined, { refusal: { reason } }));
    expect(lines).toEqual(reasons.map((reason) => words.orderRefusal[reason]));
    expect(new Set(lines).size).toBe(reasons.length);
  });

  it("says the wheat an order needs against what the realm holds, and when its farms bring it or that none come", () => {
    const food = { reason: "food", of: "wheat", need: 300 } as const;
    const wheatShort = (wait?: number | "never") =>
      shortfallLine({ kind: "short", of: "wheat", held: 40, need: 300, wait });
    expect(line(undefined, { refusal: food, short: { held: 40, wait: 4 * 3_600 } })).toBe(wheatShort(4 * 3_600));
    expect(line(undefined, { refusal: food, short: { held: 40, wait: "never" } })).toBe(wheatShort("never"));
    expect(wheatShort("never")).toContain(words.noProduction);
    expect(wheatShort()).toContain(words.wheat);
    expect(line(undefined, { refusal: food })).toBe(
      shortfallLine({ kind: "short", of: "wheat", held: undefined, need: 300 }),
    );
  });

  it("claims no distance the planner did not: fog it said nothing of is unexplored, a revealed tile is silent", () => {
    expect(line(undefined, { explored: false })).toBe("Unexplored");
    expect(tip(undefined)).toBeNull();
    expect(tip([step(ActionType.Move)])).toBeNull();
    expect(cost(undefined, { refusal: { reason: "food", of: "wheat", need: 300 } })).toBeNull();
  });
});

describe("the food an order burns", () => {
  afterEach(() => vi.restoreAllMocks());
  const explore = [step(ActionType.Move), step(ActionType.Explore)];
  const twoSteps = [step(ActionType.Move), step(ActionType.Move, 1), step(ActionType.Move, 1)];
  const rates = (rates: Record<string, number>) =>
    vi.spyOn(configManager, "getTravelFoodCostConfig").mockReturnValue(rates as never);
  const troops = (count: number) => ({ category: "Knight", count: BigInt(count) * RESOURCE_PRECISION_BIGINT }) as never;

  it("is an explore's, or a move's for each step, by the troops' food rule, and nothing for any other order", () => {
    // Blitz: 0.05 wheat a troop to explore, 0.01 a troop each step of a move.
    rates({
      exploreWheatBurnAmount: 0.05,
      exploreFishBurnAmount: 0,
      travelWheatBurnAmount: 0.01,
      travelFishBurnAmount: 0,
    });
    expect(orderFood(explore, troops(1_000))).toEqual({ wheat: 50, fish: 0 });
    expect(orderFood(twoSteps, troops(1_000))).toEqual({ wheat: 20, fish: 0 });
    expect(orderFood([step(ActionType.Move), step(ActionType.Attack, 30)], troops(1_000))).toEqual({
      wheat: 0,
      fish: 0,
    });
    expect(orderFood(undefined, troops(1_000))).toEqual({ wheat: 0, fish: 0 });
  });

  it("keeps a one-troop charge that is a fraction of a unit, and the fish where the game charges it", () => {
    rates({
      exploreWheatBurnAmount: 0.05,
      exploreFishBurnAmount: 0,
      travelWheatBurnAmount: 0.01,
      travelFishBurnAmount: 0,
    });
    expect(orderFood(explore, troops(1)).wheat).toBeCloseTo(0.05);
    // Eternum: 0.03 wheat and 0.03 fish a troop, to explore and each step of a move.
    rates({
      exploreWheatBurnAmount: 0.03,
      exploreFishBurnAmount: 0.03,
      travelWheatBurnAmount: 0.03,
      travelFishBurnAmount: 0.03,
    });
    expect(orderFood(explore, troops(1_000))).toEqual({ wheat: 30, fish: 30 });
    expect(orderFood(twoSteps, troops(1_000))).toEqual({ wheat: 60, fish: 60 });
  });
});

describe("a Shrine or a Well beside the army", () => {
  const use = [step(ActionType.Move), step(ActionType.UseSite, 0)];
  it("offers Use with what the Shrine gives: an Oath pick", () => {
    const shrine = { kind: "Shrine" as const, gain: undefined, stamina: { current: 40, max: 180 } };
    expect(line(use, { site: shrine })).toBe(words.siteUse.verb(words.shrine));
    expect(cost(use, { site: shrine })).toBe(words.siteUse.shrineGives);
  });

  it("asks an army further off to move beside the site, not a bare too-far", () => {
    const shrine = { kind: "Shrine" as const, gain: undefined, stamina: { current: 40, max: 180 } };
    expect(line(undefined, { site: shrine, refusal: { reason: "too-far" } })).toBe(words.siteUse.moveBeside);
    expect(line(undefined, { refusal: { reason: "too-far" } })).toBe(words.orderRefusal["too-far"]);
  });

  it("offers Use with the Well's refill, only what lands under the bar's maximum", () => {
    const well = (current: number) => ({ kind: "Well" as const, gain: 72, stamina: { current, max: 180 } });
    expect(line(use, { site: well(40) })).toBe(words.siteUse.verb(words.well));
    expect(cost(use, { site: well(40) })).toBe(`+72 ${words.stamina}`);
    expect(cost(use, { site: well(150) })).toBe(words.siteUse.wellToFull("+30"));
    expect(cost(use, { site: well(180) })).toBe(words.siteUse.wellWasted);
  });
});
