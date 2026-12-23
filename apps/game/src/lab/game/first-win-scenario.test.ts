import { attacksToWin, isNearHome } from "@bibliothecadao/eternum";
import {
  getNeighborHexes,
  RESOURCE_PRECISION_BIGINT,
  TROOP_TIERS,
  TROOP_TYPES,
  TroopType,
} from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { chainOf, keyedAsHeldOnChain } from "@/testing/frontier/facts";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { firstWinScenario } from "./first-win-scenario";

const ATTACK = { game_id: 1, entity_id: BigInt(SITE) };
const MOST_TILES = 8;

const playToTheFirstWin = (seed: number) => {
  const scenario = firstWinScenario(seed);
  const { startsAt } = scenario;
  const store = chainOf(scenario);
  const { spacing } = store.require("SettlementRules", { game_id: 1 });
  const send = (kind: string, fields: Record<string, string>) => {
    const rows = scenario
      .answer({ kind, fields, span: [] }, store, startsAt)
      .filter(({ model }) => model !== "StoryEvent" && model !== "BattleEvent");
    store.applyFacts(rows.map(keyedAsHeldOnChain) as never);
  };
  send("CreateExplorer", {
    structure_id: "7",
    category: String(TROOP_TYPES.indexOf(TroopType.Knight)),
    tier: String(TROOP_TIERS.indexOf("T1")),
    amount: String(2_000n * RESOURCE_PRECISION_BIGINT),
    direction: "0",
    slot: "0",
  });
  const [army] = [...store.rows("ExplorerTroops")];
  const explorer_id = String(army!.explorer_id);
  const isSeen = (hex: { col: number; row: number }) =>
    store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }) !== undefined;
  let tiles = 0;
  while (!store.get("ExpeditionSite", ATTACK)) {
    if (tiles === MOST_TILES) throw new Error(`Seed ${seed} found nothing in ${MOST_TILES} tiles`);
    const at = store.entityOccupancy(1, Number(explorer_id))!;
    const next = getNeighborHexes(at.col, at.row).find((hex) => !isSeen(hex) && isNearHome({ spacing }, hex));
    if (!next) throw new Error(`Seed ${seed} ran out of dark tiles near home after ${tiles}`);
    send("Explore", { explorer_id, direction: String(next.direction) });
    tiles += 1;
  }
  const guard = store.require("Guard", { game_id: 1, structure_id: BigInt(SITE), slot: 0 }).troops.count;
  const promised = attacksToWin(store, { game_id: 1, entity_id: army!.explorer_id }, ATTACK, startsAt);
  let attacks = 0;
  while (store.require("ExpeditionSite", ATTACK).clear === null) {
    send("BattleGuard", { attacker_id: explorer_id, defender_id: String(SITE) });
    attacks += 1;
  }
  const { stamina } = store.require("RealmSlot", { game_id: 1, structure_id: 7n, slot: 0 });
  return {
    tiles,
    guard: Number(guard / RESOURCE_PRECISION_BIGINT),
    promised,
    attacks,
    stamina: Number(stamina.amount),
  };
};

it.each([1, 2, 3, 4, 5])("new Realm %i finds a weak enemy within 8 tiles and wins in the attacks promised", (seed) => {
  const { tiles, guard, promised, attacks, stamina } = playToTheFirstWin(seed);
  expect(tiles).toBeLessThanOrEqual(MOST_TILES);
  expect(guard).toBeGreaterThanOrEqual(900);
  expect(guard).toBeLessThanOrEqual(1_100);
  expect(attacks).toBe(promised);
  expect(stamina).toBe(240 - tiles * 20 - attacks * 30);
});
