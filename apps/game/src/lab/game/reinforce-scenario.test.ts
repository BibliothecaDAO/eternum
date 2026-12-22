import { expect, it } from "vitest";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { reinforcementSource, readReinforcePlan, reinforceRange } from "@/ui/features/frontier/army/reinforce-plan";
import { marchOn } from "@/ui/features/frontier/deploy/deploy-plan";
import { armyBar } from "@/ui/features/frontier/hud/dock-armies";
import { RESOURCE_PRECISION_BIGINT, TileOccupier, VEIL_BOSSES } from "@bibliothecadao/types";
import { readStandingFrontierBeast } from "@bibliothecadao/eternum";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";

import { chainOf } from "@/testing/frontier/facts";
import { SUPPLY_POST, supplyPostScenario, veilBossScenario } from "./supply-post-scenario";
import { reinforceScenario } from "./reinforce-scenario";

const ARMY = { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) };

it("raises the troops into the army beside home, its realm paying them from its stock and their raise in wheat", () => {
  const game = reinforceScenario();
  const chain = chainOf(game);
  const realm = chain.require("Structure", { game_id: 1, entity_id: 7 });
  const before = readReinforcePlan(chain, realm, SPIRE_ARMY, game.startsAt)!;
  expect(before.current).toBe(1_498);
  const bar = armyBar(chain, chain.require("ExplorerTroops", ARMY), game.startsAt).stamina!;
  expect([bar.current, bar.perExplore]).toEqual([100, 20]);
  expect(reinforceRange(before, marchOn(bar, before.current))).toEqual({
    troopsMax: 420,
    wheatMax: 420,
    max: 404,
    kept: { wheat: 191, explores: 5 },
  });

  const amount = 100n;
  chain.applyFacts(
    game.answer(
      {
        kind: "ManageTroops",
        fields: {},
        span: ["0", "2", String(SPIRE_ARMY), String(amount * RESOURCE_PRECISION_BIGINT), "1"],
      },
      chain,
      game.startsAt,
    ) as never,
  );
  const after = readReinforcePlan(chain, realm, SPIRE_ARMY, game.startsAt)!;
  expect(chain.require("ExplorerTroops", ARMY).troops.count).toBe(1_598n * RESOURCE_PRECISION_BIGINT);
  expect(after.stock).toBe(before.stock - 100);
  expect(after.raise.wheat).toBe(before.raise.wheat - before.raise.wheatFor(100));
});

it("opens the supply-post game and charges reinforcement to the clearing home's stores", () => {
  const game = supplyPostScenario();
  const chain = chainOf(game);
  const realm = chain.require("Structure", { game_id: 1, entity_id: 7 });
  const before = readReinforcePlan(chain, realm, SPIRE_ARMY, game.startsAt)!;
  const command = {
    kind: "ManageTroops",
    fields: {},
    span: ["0", "2", String(SPIRE_ARMY), String(100n * RESOURCE_PRECISION_BIGINT), "0", String(SUPPLY_POST)],
  };
  expect(() => game.answer({ ...command, span: [...command.span.slice(0, -2), "1"] }, chain, game.startsAt)).toThrow(
    "Army is not beside its supply source",
  );
  chain.applyFacts(game.answer(command, chain, game.startsAt) as never);
  const after = readReinforcePlan(chain, realm, SPIRE_ARMY, game.startsAt)!;
  expect(chain.require("ExplorerTroops", ARMY).troops.count).toBe(1598n * RESOURCE_PRECISION_BIGINT);
  expect(after.stock).toBe(before.stock - 100);
  expect(after.raise.wheat).toBe(before.raise.wheat - before.raise.wheatFor(100));
  expect(chain.require("ExpeditionSite", { game_id: 1, entity_id: SUPPLY_POST }).clear?.home_id).toBe(7n);
});

it("turns the beaten Veil boss's tile into the Outpost the army reinforces from, for the troops the forecast names", () => {
  const game = veilBossScenario();
  const chain = chainOf(game);
  const boss = chain.entityOccupancy(1, SITE)!;
  expect(boss.category).toBe(TileOccupier.VeilBoss);
  expect(readStandingFrontierBeast(chain, 1, SITE)?.name).toBe(VEIL_BOSSES.Kitsune.name);
  const attack = {
    kind: "BattleGuard",
    fields: { attacker_id: String(SPIRE_ARMY), defender_id: String(SITE) },
    span: [],
  };
  const answered = game.answer(attack, chain, game.startsAt);
  chain.applyFacts(answered.filter(({ model }) => model !== "StoryEvent" && model !== "BattleEvent") as never);
  expect(chain.entityOccupancy(1, SITE)).toEqual({ ...boss, category: TileOccupier.SupplyPost });
  const left = chain.require("ExplorerTroops", ARMY).troops.count;
  expect(left).toBeGreaterThan(0n);
  expect(left).toBeLessThan(20_000n * RESOURCE_PRECISION_BIGINT);
  const realm = chain.require("Structure", { game_id: 1, entity_id: 7 });
  expect(reinforcementSource(chain, realm, SPIRE_ARMY, game.startsAt, SITE)).toBeTruthy();
});
