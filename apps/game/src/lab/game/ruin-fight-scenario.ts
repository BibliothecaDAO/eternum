import { SITE } from "@/ui/features/frontier/sites/site-fixture";

import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { collectArmyRelic } from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeRows } from "@bibliothecadao/eternum/game-client";
import { getNeighborHexes, StructureType, TroopType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { siteAt } from "../../testing/frontier/after-battle-scenario";
import {
  LAB_LINKED_WALLET,
  labBattleEvent,
  labBattleSide,
  type LabFact,
  type LabScenario,
  wire,
} from "@/testing/frontier/facts";
import { besideOnOpenLand, spireScenario } from "../../testing/frontier/spire-scenario";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { offeredPick } from "./oath-pick-scenario";

/** The realm the army comes from, and whose player the lab signs as. */
const HOME = 7;
/** The owner's fight on prod (10-25): 4,015 knights against a ruin's 999. */
const ARMY_TROOPS = 4_015n;
const GUARD_TROOPS = 999n;
/** The fixture keeps the recorded troop loss; ruins now award the discovered relic. */
const TROOPS_LOST = 4n;
const RELIC = { kind: "Blade", rank: 2 } as const;
/** An attack's stamina, as the map's order line names it for this army. */
const ATTACK_STAMINA = 50n;

export const ruinFightScenario = (category?: TroopType): LabScenario =>
  ruinScenario(ARMY_TROOPS, GUARD_TROOPS, besideOnOpenLand, category);

export const ruinFightOathScenario = (): LabScenario => {
  const fight = ruinFightScenario();
  return {
    ...fight,
    answer: (command, chain, now) => {
      const answered = fight.answer(command, chain, now);
      return command.kind === "BattleGuard" ? [...answered, earnedOathPick(chain)] : answered;
    },
  };
};

const earnedOathPick = (chain: NativeFactStore): LabFact => {
  const key = { game_id: 1, explorer_id: SPIRE_ARMY };
  const progress = chain.require("ArmyProgress", key);
  return {
    model: "ArmyProgress",
    key: chain.wireKeyOf("ArmyProgress", key)!,
    value: wire({ ...progress, oath_pick: offeredPick(oaths.POWER) }),
  };
};

/**
 * The owner's card of 31 October (/lab/game?scenario=ruin-far): 1,626 knights two tiles from a ruin guarded by 3,000,
 * out of an attack's reach. The card forecasts the attack all the same; only Attack waits for the army to arrive.
 */
export const ruinFarScenario = (): LabScenario => ruinScenario(1_626n, 3_000n, twoTilesFrom);

const ruinScenario = (
  armyTroops: bigint,
  guardTroops: bigint,
  place: (store: NativeFactStore, army: { col: number; row: number }) => { col: number; row: number },
  category?: TroopType,
): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const ruinTile = place(store, store.entityOccupancy(1, SPIRE_ARMY)!);
  const epoch = BigInt(Math.floor(ruinTile.row / store.require("SettlementRules", { game_id: 1 }).spacing / 4));
  const discoveryKey = { game_id: 1, structure_id: BigInt(HOME), epoch };
  const discovery = store.get("ExpeditionDiscovery", discoveryKey);
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: "0x74",
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          category: category ?? army.troops.category,
          count: armyTroops * RESOURCE_PRECISION_BIGINT,
        },
      }),
    },
    {
      model: "ExpeditionDiscovery",
      key: store.wireKeyOf("ExpeditionDiscovery", discoveryKey) ?? "0x1ab9f",
      value: wire(discovery ?? { ...discoveryKey, ruin_cleared: false }),
    },
    ...siteAt(store, ruinTile, { ...army.troops, count: guardTroops * RESOURCE_PRECISION_BIGINT }, StructureType.Ruin),
    {
      model: "RuinRelic",
      key: "0x1ab9c",
      value: wire({ game_id: 1, entity_id: BigInt(SITE), ...RELIC } satisfies NativeRows["RuinRelic"]),
    },
    {
      model: "ArmyRelics",
      key: "0x1ab9d",
      value: wire({
        game_id: 1,
        explorer_id: BigInt(SPIRE_ARMY),
        blade: 0,
        ward: 0,
        plunder: 0,
        stamina_regen: 0,
        antidote: 0,
      } satisfies NativeRows["ArmyRelics"]),
    },
  ] as never);
  return {
    ...spire,
    wallet: LAB_LINKED_WALLET,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" && Number(command.fields.defender_id) === SITE
        ? clearTheRuin(chain, BigInt(command.fields.attacker_id), spire.player, now)
        : spire.answer(command, chain, now),
  };
};

/** An open, revealed tile two steps from the army: beside a tile beside it, and not beside the army itself. */
const twoTilesFrom = (store: NativeFactStore, army: { col: number; row: number }) => {
  const near = new Set([army, ...getNeighborHexes(army.col, army.row)].map((hex) => `${hex.col},${hex.row}`));
  const taken = new Set([...store.entries("TileOccupancy")].map(([, row]) => `${row.col},${row.row}`));
  const tile = getNeighborHexes(army.col, army.row)
    .flatMap((step) => getNeighborHexes(step.col, step.row))
    .find(
      (hex) =>
        !near.has(`${hex.col},${hex.row}`) &&
        !taken.has(`${hex.col},${hex.row}`) &&
        store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }),
    );
  if (!tile) throw new Error("The lab finds no open tile two steps from the spire's army");
  return { col: tile.col, row: tile.row };
};

const clearTheRuin = (chain: NativeFactStore, explorerId: bigint, player: string, now: number): LabFact[] => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId });
  const guard = chain.require("Guard", { game_id: 1, structure_id: BigInt(SITE), slot: 0 });
  const site = chain.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) });
  const relic = chain.require("RuinRelic", { game_id: 1, entity_id: BigInt(SITE) });
  const armyKey = { game_id: 1, explorer_id: explorerId };
  const loadout = chain.require("ArmyRelics", armyKey);
  const effectKey = { ...armyKey, kind: RELIC.kind };
  const effect = chain.get("ArmyRelicEffect", effectKey) ?? null;
  const rules = chain.require("SliceRules", { game_id: 1 });
  const pickup = collectArmyRelic(loadout.blade, relic.rank, effect, BigInt(now), rules.relic_seconds_per_rank);
  const effectFact =
    effect !== pickup.effect
      ? [
          {
            model: "ArmyRelicEffect" as const,
            key: chain.wireKeyOf("ArmyRelicEffect", effectKey)!,
            value: pickup.effect && wire({ ...effectKey, ...pickup.effect }),
          },
        ]
      : [];
  const stamina = army.troops.stamina as { Inline: { amount: bigint } };
  const before = army.troops.count;
  const after = before - TROOPS_LOST * RESOURCE_PRECISION_BIGINT;
  const reward = null;
  return [
    {
      model: "Structure",
      key: chain.wireKeyOf("Structure", { game_id: 1, entity_id: BigInt(SITE) })!,
      value: null,
    },
    {
      model: "Guard",
      key: chain.wireKeyOf("Guard", { game_id: 1, structure_id: BigInt(SITE), slot: 0 })!,
      value: null,
    },
    {
      model: "TileOccupancy",
      key: chain.wireKeyOf("TileOccupancy", chain.entityOccupancy(1, SITE)!)!,
      value: null,
    },
    {
      model: "ExpeditionSite",
      key: chain.wireKeyOf("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) })!,
      value: wire({ ...site, clear: { explorer_id: explorerId, home_id: HOME, reward } }),
    },
    { model: "RuinRelic", key: chain.wireKeyOf("RuinRelic", { game_id: 1, entity_id: BigInt(SITE) })!, value: null },
    {
      model: "ArmyRelics",
      key: chain.wireKeyOf("ArmyRelics", armyKey)!,
      value: wire({ ...loadout, blade: pickup.carriedRank }),
    },
    ...effectFact,
    {
      model: "StoryEvent",
      key: "relic",
      value: wire({
        version: 2,
        game_id: 1,
        owner: player,
        entity_id: explorerId,
        tx_hash: "0x0",
        timestamp: now,
        story: {
          RelicCollected: {
            explorer_id: explorerId,
            site_id: SITE,
            kind: relic.kind,
            found_rank: relic.rank,
            previous_rank: pickup.previousRank,
            result_rank: pickup.resultRank,
            outcome: { [pickup.outcome]: null },
          },
        },
      }),
    },
    {
      model: "ExplorerTroops",
      key: chain.wireKeyOf("ExplorerTroops", { game_id: 1, explorer_id: explorerId })!,
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          count: after,
          stamina: { Inline: { amount: stamina.Inline.amount - ATTACK_STAMINA, settled_at: now, remainder: 0 } },
        },
      }),
    },
    {
      model: "StoryEvent",
      key: "payout",
      value: wire({
        version: 1,
        game_id: 1,
        owner: player,
        entity_id: HOME,
        tx_hash: "0x0",
        story: {
          SitePayout: {
            structure_id: HOME,
            explorer_id: explorerId,
            site_id: SITE,
            category: StructureType.Ruin,
            reward,
          },
        },
        timestamp: now,
      }),
    },
    labBattleEvent({
      key: "battle",
      attackerId: explorerId,
      defenderId: SITE,
      attackerOwner: HOME,
      defenderOwner: 0,
      winnerId: HOME,
      coord: { x: site.col, y: site.row },
      attacker: labBattleSide(player, army.troops, before, after),
      defender: labBattleSide("0x0", guard.troops, guard.troops.count, 0n),
      timestamp: now,
    }),
  ];
};
