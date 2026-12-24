import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { readSiteCard } from "@/ui/features/frontier/sites/site-card-plan";
import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BiomeType,
  getNeighborHexes,
  RESOURCE_PRECISION_BIGINT,
  StructureType,
  TileOccupier,
  TroopType,
} from "@bibliothecadao/types";
import { siteAt } from "./after-battle-scenario";
import { clearTheSite } from "./camp-fight-scenario";
import { reinforceScenario } from "./reinforce-scenario";
import { revealedTile } from "./spire-scenario";
import { wire, type LabScenario } from "@/testing/frontier/facts";

const SUPPLY_POST = 711;
const BOSS_POINTS = 13;
const BOSS_TROOPS = 13_000n * RESOURCE_PRECISION_BIGINT;
const BOSS_TROOPS_LEFT = 5_000n * RESOURCE_PRECISION_BIGINT;
const ARMY_TROOPS = 20_000n * RESOURCE_PRECISION_BIGINT;

export function supplyPostScenario(): LabScenario {
  const { game, position, bossTile } = armyInTheVeil();
  game.store.applyFacts([
    {
      model: "TileOccupancy",
      key: "0x1ac03",
      value: wire({
        game_id: 1,
        alt: false,
        ...bossTile,
        entity_id: BigInt(SUPPLY_POST),
        category: TileOccupier.SupplyPost,
        is_structure: true,
      }),
    },
    {
      model: "ExpeditionSite",
      key: "0x1ab96",
      value: wire({
        game_id: 1,
        entity_id: BigInt(SUPPLY_POST),
        category: StructureType.VeilBoss,
        initial_guard_count: BOSS_TROOPS,
        alt: false,
        ...bossTile,
        clear: { home_id: 7n, explorer_id: BigInt(SPIRE_ARMY), reward: null },
      }),
    },
    bossOfTheDay(game.store, SUPPLY_POST, game.startsAt, true),
  ] as never);
  return { ...game, opensOn: position };
}

export function veilBossScenario(): LabScenario {
  const { game, position, bossTile } = armyInTheVeil();
  const { store } = game;
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  store.applyFacts([
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", army)!,
      value: wire({ ...army, troops: { ...army.troops, count: ARMY_TROOPS } }),
    },
    ...siteAt(
      store,
      bossTile,
      { ...army.troops, category: TroopType.Archer, count: BOSS_TROOPS_LEFT },
      "VeilBoss",
      BOSS_TROOPS,
    ),
    bossOfTheDay(store, SITE, game.startsAt, false),
  ] as never);
  return {
    ...game,
    opensOn: position,
    answer: (command, chain, now) =>
      command.kind === "BattleGuard" && Number(command.fields.defender_id) === SITE
        ? [
            ...clearTheSite(chain, BigInt(SPIRE_ARMY), game.player, now, forecastLoss(chain, now)),
            bossOfTheDay(chain, SITE, now, true),
          ]
        : game.answer(command, chain, now),
  };
}

export const bossOfTheDay = (
  store: NativeFactStore,
  site: number,
  at: number,
  beaten: boolean,
  points: number = BOSS_POINTS,
) => {
  const boss = { game_id: 1, structure_id: 7n, epoch: BigInt(dayOf(readExpeditionRules(store, 1)!, at)!.index) };
  return {
    model: "VeilBoss" as const,
    key: store.wireKeyOf("VeilBoss", boss) ?? "0x1ab97",
    value: wire({
      ...boss,
      kind: "Kitsune",
      points,
      troops_counted: 0n,
      site_id: BigInt(site),
      beaten,
    }),
  };
};

const armyInTheVeil = () => {
  const game = reinforceScenario();
  const { store } = game;
  const { spacing } = store.require("SettlementRules", { game_id: 1 });
  const occupancy = store.entityOccupancy(1, SPIRE_ARMY)!;
  const position = { ...occupancy, col: occupancy.col + 5, row: occupancy.row + spacing };
  const { col, row } = getNeighborHexes(position.col, position.row)[0]!;
  store.applyFacts([
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", occupancy)!, value: null },
    { model: "TileOccupancy", key: "0x1ac02", value: wire(position) },
    ...[position, ...getNeighborHexes(position.col, position.row)].map((hex, index) =>
      revealedTile(`0x1ad${index}`, hex, BiomeType.Grassland),
    ),
  ] as never);
  return { game, position, bossTile: { col, row } };
};

const forecastLoss = (chain: NativeFactStore, now: number): bigint => {
  const { fight } = readSiteCard(
    chain,
    chain.require("ExpeditionSite", { game_id: 1, entity_id: BigInt(SITE) }),
    chain.require("Structure", { game_id: 1, entity_id: BigInt(SITE) }),
    { army: chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) }), timestamp: now },
  );
  if (!fight || "refused" in fight || fight.guardLeft > 0) throw new Error("The lab's army must beat the Veil boss");
  return BigInt(fight.troopsLost) * RESOURCE_PRECISION_BIGINT;
};
