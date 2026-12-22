import { configManager, WorldUpdateListener, dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { NativeFactStore, type GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";

import { rowsOf } from "@/testing/frontier/facts";
import { readSiteCard } from "@/ui/features/frontier/sites/site-card-plan";

import { campFarScenario, campFightScenario } from "./camp-fight-scenario";

const LABOR_PAID = 1_500;

afterEach(() => vi.restoreAllMocks());

it.each([campFightScenario, campFarScenario])(
  "shows what a standing camp pays before an attack (%#)",
  (makeScenario) => {
    vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
    const { store, startsAt } = makeScenario();
    const site = store.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) });
    const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
    const plan = readSiteCard(store, site, store.require("Structure", { game_id: 1, entity_id: BigInt(SITE) }), {
      army,
      timestamp: startsAt,
    });
    expect(plan.payout).toMatchObject({ resourceId: ResourcesIds.Labor, amount: LABOR_PAID });
    expect(site.clear).toBeNull();
    const rules = readExpeditionRules(store, 1)!;
    const day = dayOf(rules, startsAt)!;
    expect(day.index).toBe(Math.floor(site.row / rules.spacing / 4));
    expect(plan.fight).toEqual(
      makeScenario === campFightScenario ? { troopsLost: 333, guardLeft: 0 } : { troopsLost: 1_000, guardLeft: 2_458 },
    );
  },
);

it("answers the attack on the camp as the chain clears it, and its payout story pairs with its winning battle", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  const scenario = campFightScenario();
  const chain = new NativeFactStore();
  chain.applyFacts(rowsOf(scenario.store) as never);
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const staminaBefore = (army.troops.stamina as { Inline: { amount: bigint } }).Inline.amount;
  const laborBefore = chain.require("ResourceBalance", {
    game_id: 1,
    entity_id: 7n,
    resource_type: ResourcesIds.Labor,
  }).balance;
  const paid = vi.fn();
  new WorldUpdateListener({ store: chain } as unknown as GameClientSetup).SitePayouts.onSitePayout(paid);

  const answered = scenario.answer(
    { kind: "BattleGuard", fields: { attacker_id: String(SPIRE_ARMY), defender_id: String(SITE) }, span: [] },
    chain,
    scenario.startsAt + 10,
  );
  const isEvent = (model: string) => model === "StoryEvent" || model === "BattleEvent";
  chain.applyFacts(answered.filter((fact) => !isEvent(fact.model)) as never);
  // Herald stamps each event with its place in the transaction, as the lab's Herald does.
  answered
    .filter((fact) => isEvent(fact.model))
    .forEach((event, index) =>
      chain.applyEvent({
        model: event.model,
        key: event.key,
        value: {
          ...(event.value as Record<string, unknown>),
          event_position: { block_number: 2, transaction_hash: "0x1ab0000", transaction_index: 0, event_index: index },
        },
      }),
    );

  expect(
    chain.require("ResourceBalance", { game_id: 1, entity_id: 7n, resource_type: ResourcesIds.Labor }).balance,
  ).toBe(laborBefore + BigInt(LABOR_PAID) * RESOURCE_PRECISION_BIGINT);
  const after = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  expect(after.troops.count).toBe(4_011n * RESOURCE_PRECISION_BIGINT);
  expect((after.troops.stamina as { Inline: { amount: bigint } }).Inline.amount).toBe(staminaBefore - 50n);
  expect(chain.get("Structure", { game_id: 1, entity_id: SITE })).toBeUndefined();
  expect(chain.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) }).clear?.reward).toEqual({
    resource_type: ResourcesIds.Labor,
    amount: BigInt(LABOR_PAID) * RESOURCE_PRECISION_BIGINT,
  });
  expect(paid.mock.calls).toEqual([
    [
      expect.objectContaining({
        siteId: SITE,
        kind: "Camp",
        reward: { resourceId: ResourcesIds.Labor, amount: LABOR_PAID },
        troopsLost: 4,
      }),
    ],
  ]);
});

it("stands the far camp's army out of an attack's reach, and the card forecasts its attack all the same", () => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  const { store, startsAt } = campFarScenario();
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const site = store.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) });
  const plan = readSiteCard(store, site, store.require("Structure", { game_id: 1, entity_id: BigInt(SITE) }), {
    army,
    timestamp: startsAt,
  });
  expect(army.troops.count).toBe(1_626n * RESOURCE_PRECISION_BIGINT);
  expect(plan.guard?.count).toBe(3_000);
  expect(plan.inReach).toBe(false);
  // Forecast the next attack from beside the camp; a possible second attack does not belong in this result.
  expect(plan.fight).toEqual({ troopsLost: 1_000, guardLeft: 2_458 });
});
