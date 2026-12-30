import { SITE } from "@/ui/features/frontier/sites/site-fixture";

import { readSiteCard } from "@/ui/features/frontier/sites/site-card-plan";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { siteReward } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  getNeighborHexes,
  ResourcesIds,
  StructureType,
  TileOccupier,
  TroopType,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import { siteAt } from "./after-battle-scenario";
import {
  LAB_LINKED_WALLET,
  labBattleEvent,
  labBattleSide,
  type LabCommand,
  type LabFact,
  type LabScenario,
  wire,
} from "@/testing/frontier/facts";
import { armySpent, besideOnOpenLand, spireScenario } from "./spire-scenario";
import { nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { offeredPick } from "./oath-pick-scenario";

/** The realm the army comes from, and whose player the lab signs as. */
const HOME = 7;
const ARMY_TROOPS = 4_015n;
const GUARD_TROOPS = 999n;
/** An attack's stamina, as the map's order line names it for this army. */
const ATTACK_STAMINA = 50n;

export const campFightScenario = (category?: TroopType): LabScenario =>
  campScenario(ARMY_TROOPS, GUARD_TROOPS, besideOnOpenLand, category);

export const campFightOathScenario = (): LabScenario => {
  const fight = campFightScenario();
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

export const campFarScenario = (): LabScenario => campScenario(1_626n, 3_000n, twoTilesFrom);

const campScenario = (
  armyTroops: bigint,
  guardTroops: bigint,
  place: (store: NativeFactStore, army: { col: number; row: number }) => { col: number; row: number },
  category?: TroopType,
): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const laborKey = { game_id: 1, entity_id: BigInt(HOME), resource_type: ResourcesIds.Labor };
  const campTile = place(store, store.entityOccupancy(1, SPIRE_ARMY)!);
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
      model: "ResourceBalance",
      key: store.wireKeyOf("ResourceBalance", laborKey) ?? "0x1ab9b",
      value: wire({ ...laborKey, balance: store.get("ResourceBalance", laborKey)?.balance ?? 0n }),
    },
    ...siteAt(store, campTile, { ...army.troops, count: guardTroops * RESOURCE_PRECISION_BIGINT }),
  ] as never);
  return {
    ...spire,
    wallet: LAB_LINKED_WALLET,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" && Number(command.fields.defender_id) === SITE
        ? clearTheSite(chain, attackerOf(command), spire.player, now, forecastLoss(chain, attackerOf(command), now))
        : spire.answer(command, chain, now),
  };
};

const attackerOf = ({ fields }: LabCommand): bigint => BigInt(fields.attacker_id!);

export const forecastLoss = (chain: NativeFactStore, explorerId: bigint, now: number): bigint => {
  const { fight } = readSiteCard(
    chain,
    chain.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) }),
    chain.require("Structure", { game_id: 1, entity_id: BigInt(SITE) }),
    { army: chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId }), timestamp: now },
  );
  if (!fight || "refused" in fight || fight.guardLeft > 0) throw new Error("The lab's army must beat what it attacks");
  return BigInt(fight.troopsLost) * RESOURCE_PRECISION_BIGINT;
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

export const clearTheSite = (
  chain: NativeFactStore,
  explorerId: bigint,
  player: string,
  now: number,
  troopsLost: bigint,
  attackStamina = ATTACK_STAMINA,
): LabFact[] => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: explorerId });
  const guard = chain.require("Guard", { game_id: 1, structure_id: BigInt(SITE), slot: 0 });
  const site = chain.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) });
  const paid = siteReward(chain, site);
  const reward = paid ? { resource_type: paid.resourceType, amount: paid.amount } : null;
  const occupancy = chain.entityOccupancy(1, SITE)!;
  const before = army.troops.count;
  const after = before - troopsLost;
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
      key: chain.wireKeyOf("TileOccupancy", occupancy)!,
      value:
        site.category === StructureType.VeilBoss ? wire({ ...occupancy, category: TileOccupier.SupplyPost }) : null,
    },
    {
      model: "ExpeditionSite",
      key: chain.wireKeyOf("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) })!,
      value: wire({ ...site, clear: { explorer_id: explorerId, home_id: HOME, reward } }),
    },
    ...(paid ? [balanceWith(chain, paid)] : []),
    ...armyFought(chain, explorerId, after, attackStamina, now),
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
            category: site.category,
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

export const armyFought = (
  chain: NativeFactStore,
  explorerId: bigint,
  count: bigint,
  stamina: bigint,
  now: number,
): LabFact[] => {
  const spent = armySpent(chain, explorerId, stamina, now);
  const key = { game_id: 1, explorer_id: explorerId };
  const army =
    spent.model === "ExplorerTroops"
      ? (spent.value as { troops: object })
      : (wire(chain.require("ExplorerTroops", key)) as { troops: object });
  return [
    ...(spent.model === "ExplorerTroops" ? [] : [spent]),
    {
      model: "ExplorerTroops",
      key: chain.wireKeyOf("ExplorerTroops", key)!,
      value: wire({ ...army, troops: { ...army.troops, count } }),
    },
  ];
};

const balanceWith = (chain: NativeFactStore, paid: { resourceType: ResourcesIds; amount: bigint }): LabFact => {
  const key = { game_id: 1, entity_id: BigInt(HOME), resource_type: paid.resourceType };
  const held = chain.require("ResourceBalance", key);
  return {
    model: "ResourceBalance",
    key: chain.wireKeyOf("ResourceBalance", key)!,
    value: wire({ ...held, balance: held.balance + paid.amount }),
  };
};
