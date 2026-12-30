import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { SITE, SITE_OCCUPIER } from "@/ui/features/frontier/sites/site-fixture";
import type { SiteKind } from "@bibliothecadao/eternum";
import type { HeraldHistoryEvent } from "@bibliothecadao/eternum/game-sync";
import { ResourcesIds, StructureType, type TroopType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  labBattleEvent,
  labBattleSide,
  type LabCommand,
  type LabFact,
  type LabScenario,
  wire,
} from "@/testing/frontier/facts";
import { besideOnOpenLand, spireScenario } from "./spire-scenario";

/** The camp the army cleared before the fight. */
const CLEARED_CAMP = 711;
/** How long both stay on battle cooldown after the fight: longer than a session. */
const COOLDOWN_SECONDS = 3_600;

export const afterBattleScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const armyTile = store.entityOccupancy(1, SPIRE_ARMY)!;
  const campTile = besideOnOpenLand(store, armyTile);
  // The map reads a battle's cooldown against the wall clock (getBattleTimerLeft), not the lab's chain clock.
  const cooldownEnd = Math.floor(Date.now() / 1_000) + COOLDOWN_SECONDS;
  const afterTheFight = (count: bigint) => ({
    ...army.troops,
    count: count * RESOURCE_PRECISION_BIGINT,
    battle_cooldown_end: cooldownEnd,
  });
  store.applyFacts([
    { model: "ExplorerTroops", key: "0x74", value: wire({ ...army, troops: afterTheFight(4_015n) }) },
    ...siteAt(store, campTile, afterTheFight(999n)),
    clearedCampAt(armyTile),
  ] as never);
  return {
    ...spire,
    // The camp the other player lost at, which Herald holds and the player's map never loads.
    farSites: [
      wire({
        game_id: 1,
        entity_id: FAR_SITE,
        category: StructureType.Camp,
        initial_guard_count: 2_400n * RESOURCE_PRECISION_BIGINT,
        alt: false,
        col: 9,
        row: campTile.row,
        clear: null,
      }) as Record<string, unknown>,
    ],
    history: [
      // Another player's lost fight at a site this client never loaded (owner, 28 October: "Loaf attacked Runegrasp").
      fight(
        spire.startsAt - 60,
        2,
        { player: OTHER_PLAYER, army: 9_002, site: FAR_SITE, coord: { col: 9, row: campTile.row } },
        [
          [300n, 0n],
          [2_400n, 2_310n],
        ],
      ),
      fight(spire.startsAt - 120, 1, { player: spire.player, army: SPIRE_ARMY, site: SITE, coord: campTile }, [
        [4_716n, 4_015n],
        [3_000n, 999n],
      ]),
    ],
  };
};

/**
 * The same army after its fight with a point spent on Battle at rank IV (/lab/game?scenario=point-spent): its Feed row,
 * as dev-playtest-2 (10-31) found it, said "spent a point Battle epic" where the army panel says ranks I–V.
 */
export const pointSpentScenario = (): LabScenario => {
  const battle = afterBattleScenario();
  const at = battle.startsAt - 30;
  const hash = "0x5b1";
  return {
    ...battle,
    history: [
      {
        block_number: 900_003,
        transaction_index: 0,
        event_index: 0,
        game_id: "1",
        model: "StoryEvent",
        transaction_hash: hash,
        value: {
          game_id: "0x1",
          owner: battle.player,
          entity_id: String(SPIRE_ARMY),
          tx_hash: hash,
          story: {
            SkillPointSpent: { explorer_id: String(SPIRE_ARMY), choice: "Battle", tier: 4, point_rank: 4, stamina: 0 },
          },
          timestamp: `0x${at.toString(16)}`,
        },
      },
      ...(battle.history ?? []),
    ],
  };
};

/** Another player, and a site of theirs far from the player's army, which the player's map never loads. */
const OTHER_PLAYER = "0x10af";
const FAR_SITE = 4_242;

/** A fight on a site as Herald's history keeps it: the attacker's and the guard's troops before and after. */
export const fight = (
  at: number,
  block: number,
  side: { player: string; army: number; site: number; coord: { col: number; row: number } },
  [[armyBefore, armyAfter], [guardBefore, guardAfter]]: [bigint, bigint][],
  guard: TroopType = "Knight",
): HeraldHistoryEvent => {
  const hash = `0xf16${block}`;
  const troops = (player: string, before: bigint, after: bigint, category: TroopType = "Knight") => ({
    player,
    category,
    tier: "T2",
    before: String(before * RESOURCE_PRECISION_BIGINT),
    after: String(after * RESOURCE_PRECISION_BIGINT),
    roll: 0,
  });
  return {
    block_number: 900_000 + block,
    transaction_index: 0,
    event_index: 0,
    game_id: "1",
    model: "BattleEvent",
    transaction_hash: hash,
    value: {
      game_id: "0x1",
      attacker_id: String(side.army),
      defender_id: String(side.site),
      coord: { x: side.coord.col, y: side.coord.row, alt: false },
      max_reward: [],
      attacker: troops(side.player, armyBefore, armyAfter),
      defender: troops("0x0", guardBefore, guardAfter, guard),
      tx_hash: hash,
      timestamp: `0x${at.toString(16)}`,
    },
  };
};

/** The guard's losses and the attacker's, in the lab's fight: the guard falls, the attacker loses a third of its count. */
const LOSS_DIVISOR = 3n;

export const fightScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  store.applyFacts([
    ...siteAt(store, besideOnOpenLand(store, store.entityOccupancy(1, SPIRE_ARMY)!), {
      ...army.troops,
      count: 999n * RESOURCE_PRECISION_BIGINT,
    }),
  ] as never);
  return {
    ...spire,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" ? answerFight(command, chain, now) : spire.answer(command, chain, now),
  };
};

export const fightLostScenario = (): LabScenario => {
  const fight = fightScenario();
  return {
    ...fight,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" ? answerLostFight(command, chain, now) : fight.answer(command, chain, now),
  };
};

const answerLostFight = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] => {
  const [attackerId, defenderId] = command.span.slice(1).map((felt) => BigInt(felt));
  const [armyKey, army] = [...chain.entries("ExplorerTroops")].find(([, row]) => row.explorer_id === attackerId)!;
  const [guardKey, guard] = [...chain.entries("Guard")].find(([, row]) => row.structure_id === defenderId)!;
  const site = chain.entityOccupancy(1, Number(defenderId))!;
  const guardLeft = guard.troops.count - guard.troops.count / LOSS_DIVISOR;
  const [tileKey] = [...chain.entries("TileOccupancy")].find(([, row]) => row.entity_id === attackerId)!;
  return [
    { model: "TileOccupancy", key: tileKey, value: null },
    { model: "ExplorerTroops", key: armyKey, value: null },
    { model: "ArmyDay", key: chain.wireKeyOf("ArmyDay", { game_id: 1, explorer_id: attackerId })!, value: null },
    { model: "Guard", key: guardKey, value: wire({ ...guard, troops: { ...guard.troops, count: guardLeft } }) },
    labBattleEvent({
      attackerId,
      defenderId,
      attackerOwner: army.owner,
      defenderOwner: 0,
      winnerId: 0,
      coord: { x: site.col, y: site.row },
      attacker: labBattleSide(
        chain.require("Structure", { game_id: 1, entity_id: army.owner }).owner,
        army.troops,
        army.troops.count,
        0n,
      ),
      defender: labBattleSide("0x0", guard.troops, guard.troops.count, guardLeft),
      timestamp: now,
    }),
  ];
};

const answerFight = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] => {
  const [attackerId, defenderId] = command.span.slice(1).map((felt) => BigInt(felt));
  const [guardKey, guard] = [...chain.entries("Guard")].find(([, row]) => row.structure_id === defenderId)!;
  const [armyKey, army] = [...chain.entries("ExplorerTroops")].find(([, row]) => row.explorer_id === attackerId)!;
  const rules = chain.require("SliceRules", { game_id: 1 });
  const stamina = army.troops.stamina as { Inline: { amount: bigint } };
  return [
    {
      model: "Guard",
      key: guardKey,
      value: wire({ ...guard, troops: { ...guard.troops, count: 0n }, destroyed_tick: now }),
    },
    {
      model: "ExplorerTroops",
      key: armyKey,
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          count: army.troops.count - army.troops.count / LOSS_DIVISOR,
          stamina: {
            Inline: {
              amount: stamina.Inline.amount - BigInt(rules.troop_stamina_config.stamina_attack_req),
              settled_at: now,
              remainder: 0,
            },
          },
          battle_cooldown_end: now + rules.battle_config.cooldown_seconds,
        },
      }),
    },
  ];
};

/**
 * A camp the spire's army cleared, on the tile given (by default the after-battle camp the army stands on): the site's
 * row with its receipt, as clear_site leaves it.
 */
export const clearedCampAt = (
  tile: { col: number; row: number },
  camp: { key: string; entityId: number } = { key: "0x1ab96", entityId: CLEARED_CAMP },
): LabFact => ({
  model: "ExpeditionSite",
  key: camp.key,
  value: wire({
    game_id: 1,
    entity_id: camp.entityId,
    category: StructureType.Camp,
    initial_guard_count: 1_600n * RESOURCE_PRECISION_BIGINT,
    alt: false,
    col: tile.col,
    row: tile.row,
    clear: {
      explorer_id: SPIRE_ARMY,
      home_id: 7,
      reward: { resource_type: ResourcesIds.Essence, amount: 4_800n * RESOURCE_PRECISION_BIGINT },
    },
  }),
});

export const siteAt = (
  store: ReturnType<typeof spireScenario>["store"],
  tile: { col: number; row: number },
  guard: object,
  kind: SiteKind = "Camp",
  found: bigint = 3_000n * RESOURCE_PRECISION_BIGINT,
): LabFact[] => [
  {
    model: "Structure",
    key: "0x71",
    value: wire({
      ...store.require("Structure", { game_id: 1, entity_id: 7 }),
      entity_id: SITE,
      owner: 0,
      base: {
        category: StructureType[kind],
        level: 0,
        created_at: 1,
        troop_max_guard_count: 1,
        troop_max_explorer_count: 0,
        starting_troops_granted: true,
      },
    }),
  },
  {
    model: "ExpeditionSite",
    key: "0x72",
    value: wire({
      game_id: 1,
      entity_id: SITE,
      category: StructureType[kind],
      initial_guard_count: found,
      alt: false,
      ...tile,
      clear: null,
    }),
  },
  {
    model: "Guard",
    key: "0x73",
    value: wire({ game_id: 1, structure_id: SITE, slot: 0, troops: guard, destroyed_tick: 0, oaths: 0 }),
  },
  {
    model: "TileOccupancy",
    key: "0x1ab95",
    value: {
      game_id: 1,
      alt: false,
      ...tile,
      entity_id: SITE,
      category: SITE_OCCUPIER[kind],
      is_structure: true,
    },
  },
];
