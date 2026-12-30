import { forecastAttack, isNearHome } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeModelName, NativeRows } from "@bibliothecadao/eternum/game-client";
import {
  getNeighborHexes,
  type HexPosition,
  ordersOfAspect,
  RESOURCE_PRECISION_BIGINT,
  TroopType,
} from "@bibliothecadao/types";

import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { frontierCombatRules, SITE } from "@/ui/features/frontier/sites/site-fixture";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { deployLike, exploreTile, moveArmy, placeBuilding } from "./actions-scenario";
import { siteAt } from "./after-battle-scenario";
import { armyFought, clearTheSite } from "./camp-fight-scenario";
import { raceGoalFact } from "./race-scenario";
import { spireScenario } from "./spire-scenario";
import { startingBalances } from "@/testing/frontier/starting-home-facts";
import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";

const HOME = 7n;
const BASIS_POINTS = 10_000;

export const firstWinScenario = (seed: number): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const like = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  store.applyFacts(withoutTheOldRealm(store, spire.opensOn) as never);
  store.applyFacts(aNewRealm(store) as never);
  const luck = rolls(seed);
  let emptyReveals = 0;
  const explore = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] => {
    const revealed = exploreTile(command, chain, now);
    const { col, row } = revealed[0]!.value as HexPosition;
    const find = findAt(chain, { col, row }, emptyReveals, luck);
    emptyReveals = find ? 0 : emptyReveals + 1;
    if (!find || chain.get("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) })) return revealed;
    const guard = { ...like.troops, category: TroopType.Knight, count: find.troops, stamina: NO_STAMINA };
    return [
      ...revealed.filter(({ model }) => model !== "TileOccupancy"),
      ...siteAt(chain, { col, row }, guard, find.kind, find.troops),
    ];
  };
  const answers: Record<string, LabScenario["answer"]> = {
    CreateBuilding: placeBuilding,
    CreateExplorer: deployLike(like),
    Move: moveArmy,
    Explore: explore,
    BattleGuard: (command, chain, now) => fightTheGuard(command, chain, now, spire.player),
  };
  return {
    ...spire,
    answer: (command, chain, now) => (answers[command.kind] ?? spire.answer)(command, chain, now),
  };
};

export const NO_STAMINA = { Inline: { amount: 0n, settled_at: 0, remainder: 0 } };

const withoutTheOldRealm = (store: NativeFactStore, site: HexPosition): LabFact[] => {
  const seen = new Set([site, ...getNeighborHexes(site.col, site.row)].map(({ col, row }) => `${col},${row}`));
  return [
    ...without(store, "ExplorerTroops"),
    ...without(store, "ArmyDay"),
    ...without(store, "ArmyProgress"),
    ...without(store, "ArmyCombat"),
    ...without(store, "ExpeditionSpire"),
    ...without(store, "RealmSlot"),
    ...without(store, "TileOccupancy", ({ entity_id }) => entity_id === BigInt(SPIRE_ARMY)),
    ...without(store, "TileOpt", ({ col, row }) => !seen.has(`${col},${row}`)),
    ...without(store, "ResourceBalance", ({ entity_id }) => entity_id === HOME),
  ];
};

const aNewRealm = (store: NativeFactStore): LabFact[] => [
  raceGoalFact(),
  ...[...store.rows("RealmResearch")].map((row) => ({
    model: "RealmResearch",
    key: store.wireKeyOf("RealmResearch", row)!,
    value: wire({ ...row, level: 0 }),
  })),
  {
    model: "SliceRules",
    key: store.wireKeyOf("SliceRules", { game_id: 1 })!,
    value: wire({
      ...store.require("SliceRules", { game_id: 1 }),
      ...frontierCombatRules(frontierSeasonOnePreset.balance.troop.stamina),
    }),
  },
  ofAnOrder(store),
  ...startingBalances(HOME),
];

const ofAnOrder = (store: NativeFactStore): LabFact => {
  const realm = store.require("Structure", { game_id: 1, entity_id: HOME });
  const { orderId: order } = ordersOfAspect(1)[0]!;
  return {
    model: "Structure",
    key: store.wireKeyOf("Structure", realm)!,
    value: wire({ ...realm, metadata: { ...realm.metadata, order } }),
  };
};

const without = <M extends NativeModelName>(
  store: NativeFactStore,
  model: M,
  leaves: (row: NativeRows[M]) => boolean = () => true,
): LabFact[] =>
  [...store.rows(model)]
    .filter(leaves)
    .map((row) => ({ model, key: store.wireKeyOf(model, row as never)!, value: null }));

const fightTheGuard = (command: LabCommand, chain: NativeFactStore, now: number, player: string): LabFact[] => {
  const key = (entity_id: bigint) => ({ game_id: 1, entity_id });
  const attackerId = BigInt(command.fields.attacker_id!);
  const siteId = BigInt(command.fields.defender_id!);
  const forecast = forecastAttack(chain, key(attackerId), key(siteId), now);
  if (forecast?.outcome !== "fights") throw new Error(`The lab's army cannot attack: ${forecast?.outcome}`);
  const { attacker, defender, attackerLoss } = forecast.exchange;
  const stamina = BigInt(chain.require("SliceRules", { game_id: 1 }).troop_stamina_config.stamina_attack_req);
  if (defender.count === 0n) return clearTheSite(chain, attackerId, player, now, attackerLoss, stamina);
  const guardKey = { game_id: 1, structure_id: siteId, slot: 0 };
  const guard = chain.require("Guard", guardKey);
  return [
    ...armyFought(chain, attackerId, attacker.count, stamina, now),
    {
      model: "Guard",
      key: chain.wireKeyOf("Guard", guardKey)!,
      value: wire({ ...guard, troops: { ...guard.troops, count: defender.count } }),
    },
  ];
};

const rolls = (seed: number) => {
  let state = seed;
  return (below: number): number => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
};

const findAt = (
  chain: NativeFactStore,
  tile: HexPosition,
  emptyReveals: number,
  luck: (below: number) => number,
): { kind: "Beasts" | "Camp"; troops: bigint } | null => {
  const { spacing } = chain.require("SettlementRules", { game_id: 1 });
  const ring = isNearHome({ spacing }, tile) ? 1 : 2;
  const rules = chain.require("RingRules", { game_id: 1, layer: 0, ring });
  const { herd_bps, camp_bps, empty_reveal_limit } = rules.discovery;
  const drawn = luck(emptyReveals >= empty_reveal_limit ? herd_bps + camp_bps : BASIS_POINTS);
  if (drawn >= herd_bps + camp_bps) return null;
  const spread = (rules.troops * rules.spread_percent) / 100;
  return {
    kind: drawn < herd_bps ? "Beasts" : "Camp",
    troops: BigInt(rules.troops - spread + luck(2 * spread + 1)) * RESOURCE_PRECISION_BIGINT,
  };
};
