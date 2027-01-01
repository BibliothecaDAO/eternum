import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { TileOccupier, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { readDeepMap, nativeOathConstants as oaths, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { deepScenario, HELD_SITE, siteId } from "./deep-scenario";
import { siteAt } from "./after-battle-scenario";
import { boonDayFacts } from "./boon-scenario";
import { labBattleEvent, labBattleSide, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { besideOnOpenLand, spireScenario } from "./spire-scenario";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";

import marks from "../../../../../contracts/l3/world-native/tests/fixtures/frontier-marks.txt?raw";
const attackCost = release.definition.rules.troop_stamina_config.stamina_attack_req;
const EXCHANGES = marks.trim().split(/\s+/).map(BigInt);
import oathDamage from "../../../../../contracts/l3/world-native/tests/fixtures/oath-damage.txt?raw";
const OATH_EXCHANGES = oathDamage
  .trim()
  .split(/\s+/)
  .map(BigInt)
  .filter((_, index) => index % 10 >= 6);

export function battleTargetScenario(withOaths = false): LabScenario {
  const game = spireScenario();
  const troops = prepareBattleArmy(game);
  if (withOaths) holdDamageOaths(game.store, BigInt(SPIRE_ARMY));
  const tile = besideOnOpenLand(game.store, game.store.entityOccupancy(1, SPIRE_ARMY)!);
  game.store.applyFacts(
    siteAt(game.store, tile, { ...troops, category: "Knight" }).map((fact) => ({
      ...fact,
      value: wire(fact.value),
    })),
  );
  return {
    ...game,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" && Number(command.fields.defender_id) === SITE
        ? exchange(chain, BigInt(command.fields.attacker_id), now, BigInt(SITE), withOaths)
        : game.answer(command, chain, now),
  };
}

const RIVAL_ASPECT = 2;

export function deepBattleTargetScenario(): LabScenario {
  const game = deepScenario();
  const troops = prepareBattleArmy(game);
  const { store } = game;
  const map = readDeepMap(store, game.startsAt, 1);
  if (map.status !== "ready") throw new Error("The battle target needs a ready Deep");
  const site = map.sites.find(({ id }) => id === siteId(HELD_SITE))!;
  const garrison = site.garrisons[0]!;
  const guard = store.require("Guard", { game_id: 1, structure_id: site.id, slot: garrison.slot });
  const aspect = store.require("HomeAspect", { game_id: 1, home: garrison.home });
  const held = store.require("DeepSite", { game_id: 1, entity_id: site.id });
  const structure = store.require("Structure", { game_id: 1, entity_id: site.id });
  const holder = store.require("Structure", { game_id: 1, entity_id: garrison.home });
  const rules = store.require("SliceRules", { game_id: 1 });
  const tickSeconds = 3600;
  const tick = Math.floor(game.startsAt / tickSeconds);
  const army = store.require("DeepArmy", { game_id: 1, explorer_id: SPIRE_ARMY });
  store.applyFacts([
    {
      model: "Guard",
      key: store.wireKeyOf("Guard", guard)!,
      value: wire({ ...guard, troops: { ...troops, category: "Knight" } }),
    },
    {
      model: "HomeAspect",
      key: store.wireKeyOf("HomeAspect", aspect)!,
      value: wire({ ...aspect, aspect: RIVAL_ASPECT }),
    },
    { model: "DeepSite", key: store.wireKeyOf("DeepSite", held)!, value: wire({ ...held, aspect: RIVAL_ASPECT }) },
    {
      model: "Structure",
      key: store.wireKeyOf("Structure", structure)!,
      value: wire({ ...structure, owner: holder.owner }),
    },
    {
      model: "SliceRules",
      key: store.wireKeyOf("SliceRules", rules)!,
      value: wire({ ...rules, tick_config: { ...rules.tick_config, armies_tick_in_seconds: tickSeconds } }),
    },
    { model: "DeepArmy", key: store.wireKeyOf("DeepArmy", army)!, value: wire({ ...army, last_tick: tick }) },
    {
      model: "DeepTick",
      key: store.wireKeyOf("DeepTick", { game_id: 1 })!,
      value: wire({ game_id: 1, paid_tick: tick }),
    },
    ...boonDayFacts(store, RIVAL_ASPECT, 0, {}),
    {
      model: "AltarMinutes",
      key: "0xdee20",
      value: { game_id: 1, aspect: RIVAL_ASPECT, traveller: 48, hunter: 0, worker: 0, warrior: 0 },
    },
  ]);
  return {
    ...game,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" && BigInt(command.fields.defender_id) === site.id
        ? exchange(chain, BigInt(command.fields.attacker_id), now, site.id, false, garrison.slot)
        : game.answer(command, chain, now),
  };
}

export const RIVAL_DEEP_ARMY = 401n;

export function deepArmyBattleScenario(): LabScenario {
  const game = deepScenario();
  const troops = prepareBattleArmy(game);
  const { store } = game;
  const rules = store.require("SliceRules", { game_id: 1 });
  const tickSeconds = 3600;
  const tick = Math.floor(game.startsAt / tickSeconds);
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  const ownArmy = store.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  const ownHome = store.require("Structure", { game_id: 1, entity_id: ownArmy.owner });
  const ownDeep = store.require("DeepArmy", { game_id: 1, explorer_id: SPIRE_ARMY });
  const rivalHome = 11n;
  store.applyFacts([
    {
      model: "SliceRules",
      key: store.wireKeyOf("SliceRules", rules)!,
      value: wire({ ...rules, tick_config: { ...rules.tick_config, armies_tick_in_seconds: tickSeconds } }),
    },
    { model: "DeepArmy", key: store.wireKeyOf("DeepArmy", ownDeep)!, value: wire({ ...ownDeep, last_tick: tick }) },
    {
      model: "DeepTick",
      key: store.wireKeyOf("DeepTick", { game_id: 1 })!,
      value: wire({ game_id: 1, paid_tick: tick }),
    },
    { model: "Structure", key: "0xdab1", value: wire({ ...ownHome, entity_id: rivalHome, owner: "0x333" }) },
    { model: "HomeAspect", key: "0xdab2", value: { game_id: 1, home: String(rivalHome), aspect: 2 } },
    {
      model: "ExplorerTroops",
      key: "0xdab3",
      value: wire({
        ...ownArmy,
        explorer_id: RIVAL_DEEP_ARMY,
        owner: rivalHome,
        troops: { ...troops, category: "Knight" },
      }),
    },
    { model: "ArmyDay", key: "0xdab4", value: { game_id: 1, explorer_id: String(RIVAL_DEEP_ARMY), day: "0" } },
    {
      model: "ArmyProgress",
      key: "0xdab5",
      value: wire({
        ...store.require("ArmyProgress", { game_id: 1, explorer_id: SPIRE_ARMY }),
        explorer_id: RIVAL_DEEP_ARMY,
      }),
    },
    {
      model: "DeepArmy",
      key: "0xdab6",
      value: { game_id: 1, explorer_id: String(RIVAL_DEEP_ARMY), last_tick: String(tick) },
    },
    {
      model: "TileOccupancy",
      key: "0xdab7",
      value: {
        game_id: 1,
        alt: false,
        col: at.col - 1,
        row: at.row,
        entity_id: String(RIVAL_DEEP_ARMY),
        category: TileOccupier.ExplorerKnightT1,
        is_structure: false,
      },
    },
  ]);
  return {
    ...game,
    answer: (command, chain, now) =>
      command.kind === "Battle" && BigInt(command.fields.defender_id) === RIVAL_DEEP_ARMY
        ? armyExchange(chain, BigInt(command.fields.attacker_id), now, RIVAL_DEEP_ARMY)
        : game.answer(command, chain, now),
  };
}

function holdDamageOaths(store: NativeFactStore, explorer_id: bigint) {
  const key = { game_id: 1, explorer_id };
  const progress = store.require("ArmyProgress", key);
  store.applyFacts([
    {
      model: "ArmyProgress",
      key: store.wireKeyOf("ArmyProgress", key)!,
      value: wire({
        ...progress,
        oath_slots: 3,
        oaths: (1 << (oaths.POWER - 1)) | (1 << (oaths.GIANTS - 1)),
      }),
    },
  ]);
}

function prepareBattleArmy(game: LabScenario) {
  const { store } = game;
  const key = { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) };
  const army = store.require("ExplorerTroops", key);
  const rules = store.require("SliceRules", { game_id: 1 });
  const troops = {
    ...army.troops,
    category: "Archer" as const,
    count: 1000n * RESOURCE_PRECISION_BIGINT,
    battle_cooldown_end: 0,
    stamina: { Inline: { amount: 100n, settled_at: game.startsAt, remainder: 0 } },
  };
  store.applyFacts([
    { model: "ExplorerTroops", key: store.wireKeyOf("ExplorerTroops", key)!, value: wire({ ...army, troops }) },
    {
      model: "ArmyCombat",
      key: store.wireKeyOf("ArmyCombat", key) ?? "0xc801",
      value: wire({ ...key, last_target: 0 }),
    },
    {
      model: "SliceRules",
      key: store.wireKeyOf("SliceRules", { game_id: 1 })!,
      value: wire({
        ...rules,
        battle_config: { ...rules.battle_config, cooldown_seconds: 0 },
        troop_damage_config: {
          ...rules.troop_damage_config,
          damage_biome_bonus_num: 0,
          damage_scaling_factor: BigInt(release.definition.rules.troop_damage_config.damage_scaling_factor),
        },
        troop_stamina_config: {
          ...rules.troop_stamina_config,
          stamina_gain_per_tick: 0,
          stamina_attack_req: attackCost,
          stamina_defense_req: 0,
          damage_stamina_refund: false,
        },
      }),
    },
  ]);
  return troops;
}

function exchange(
  store: NativeFactStore,
  explorerId: bigint,
  now: number,
  siteId: bigint,
  withOaths: boolean,
  garrisonSlot?: number,
): LabFact[] {
  const key = { game_id: 1, explorer_id: explorerId };
  const army = store.require("ExplorerTroops", key);
  const combat = store.require("ArmyCombat", key);
  const guard = store.require("Guard", { game_id: 1, structure_id: siteId, slot: garrisonSlot ?? 0 });
  const target = siteId;
  const offset = garrisonSlot === undefined ? 0 : 4;
  const [before, guardBefore, attackerAfter, defenderAfter] = (withOaths ? OATH_EXCHANGES : EXCHANGES).slice(
    offset,
    offset + 4,
  );
  if (
    army.troops.count !== before! * RESOURCE_PRECISION_BIGINT ||
    guard.troops.count !== guardBefore! * RESOURCE_PRECISION_BIGINT ||
    !("Inline" in army.troops.stamina)
  )
    throw new Error("Battle proof has no matching exchange");
  const defenderTile = store.entityOccupancy(1, Number(siteId))!;
  const attackerHome = store.require("Structure", { game_id: 1, entity_id: army.owner });
  const defenderStructure = store.require("Structure", { game_id: 1, entity_id: siteId });
  return [
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", key)!,
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          count: attackerAfter! * RESOURCE_PRECISION_BIGINT,
          stamina: {
            Inline: { amount: army.troops.stamina.Inline.amount - BigInt(attackCost), settled_at: now, remainder: 0 },
          },
        },
      }),
    },
    {
      model: "Guard",
      key: store.wireKeyOf("Guard", guard)!,
      value: wire({ ...guard, troops: { ...guard.troops, count: defenderAfter! * RESOURCE_PRECISION_BIGINT } }),
    },
    ...(combat.last_target === target
      ? []
      : [
          {
            model: "ArmyCombat",
            key: store.wireKeyOf("ArmyCombat", key)!,
            value: wire({ ...combat, last_target: target }),
          },
        ]),
    labBattleEvent({
      attackerId: explorerId,
      defenderId: siteId,
      attackerOwner: army.owner,
      defenderOwner: defenderStructure.entity_id,
      winnerId: defenderAfter === 0n ? army.owner : defenderStructure.entity_id,
      coord: { x: defenderTile.col, y: defenderTile.row },
      attacker: labBattleSide(
        attackerHome.owner,
        army.troops,
        army.troops.count,
        attackerAfter! * RESOURCE_PRECISION_BIGINT,
      ),
      defender: labBattleSide(
        defenderStructure.owner,
        guard.troops,
        guard.troops.count,
        defenderAfter! * RESOURCE_PRECISION_BIGINT,
      ),
      timestamp: now,
    }),
  ];
}

function armyExchange(store: NativeFactStore, explorerId: bigint, now: number, defenderId: bigint): LabFact[] {
  const key = { game_id: 1, explorer_id: explorerId };
  const defenderKey = { game_id: 1, explorer_id: defenderId };
  const army = store.require("ExplorerTroops", key);
  const defender = store.require("ExplorerTroops", defenderKey);
  const combat = store.require("ArmyCombat", key);
  const [before, defenderBefore, attackerAfter, defenderAfter] = EXCHANGES;
  if (
    army.troops.count !== before! * RESOURCE_PRECISION_BIGINT ||
    defender.troops.count !== defenderBefore! * RESOURCE_PRECISION_BIGINT ||
    !("Inline" in army.troops.stamina)
  )
    throw new Error("Army battle proof has no matching exchange");
  const defenderTile = store.entityOccupancy(1, Number(defenderId))!;
  const attackerHome = store.require("Structure", { game_id: 1, entity_id: army.owner });
  const defenderHome = store.require("Structure", { game_id: 1, entity_id: defender.owner });
  return [
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", key)!,
      value: wire({
        ...army,
        troops: {
          ...army.troops,
          count: attackerAfter! * RESOURCE_PRECISION_BIGINT,
          stamina: {
            Inline: { amount: army.troops.stamina.Inline.amount - BigInt(attackCost), settled_at: now, remainder: 0 },
          },
        },
      }),
    },
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", defenderKey)!,
      value: wire({ ...defender, troops: { ...defender.troops, count: defenderAfter! * RESOURCE_PRECISION_BIGINT } }),
    },
    ...(combat.last_target === defenderId
      ? []
      : [
          {
            model: "ArmyCombat",
            key: store.wireKeyOf("ArmyCombat", key)!,
            value: wire({ ...combat, last_target: defenderId }),
          },
        ]),
    labBattleEvent({
      attackerId: explorerId,
      defenderId,
      attackerOwner: army.owner,
      defenderOwner: defender.owner,
      winnerId: defenderAfter === 0n ? army.owner : defender.owner,
      coord: { x: defenderTile.col, y: defenderTile.row },
      attacker: labBattleSide(
        attackerHome.owner,
        army.troops,
        army.troops.count,
        attackerAfter! * RESOURCE_PRECISION_BIGINT,
      ),
      defender: labBattleSide(
        defenderHome.owner,
        defender.troops,
        defender.troops.count,
        defenderAfter! * RESOURCE_PRECISION_BIGINT,
      ),
      timestamp: now,
    }),
  ];
}
