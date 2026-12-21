import { buildingOutputLevel, readExpeditionRules, setBuildingCount } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BUILDINGS_CENTER,
  BuildingType,
  castleLaborScale,
  getNeighborHexes,
  RESOURCE_PRECISION,
  ResourcesIds,
} from "@bibliothecadao/types";

import { dayClock } from "@/ui/features/frontier/hud/day-clock";
import { madeStore, type MadeResource, storeBuilding } from "@/ui/features/frontier/stores";

import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { armyProgress, spireScenario } from "./spire-scenario";
import { armyStaminaFact, researchedFact, researchRulesFact } from "@/ui/features/frontier/research/research-fixture";
import { UNLIMITED_OUTPUT } from "@/testing/frontier/starting-home-facts";

/** The rows changed here, under the keys their fixtures write them by (deploy, kit lab and site fixtures). */
const FIXTURE_KEYS = {
  army: "0x74",
} as const;

/** Frontier's production rates a second and explore cost (config/source/frontier), not the HUD fixture's. */
const WORKSHOP_RATE = 0.056;
const EXPLORE_STAMINA = 20;
const REALM_RATES: Partial<Record<ResourcesIds, number>> = {
  [ResourcesIds.Labor]: 0.028,
  [ResourcesIds.Knight]: 0.028,
  [ResourcesIds.Wheat]: 0.084,
};

/** The minutes left in the day when the lab opens: inside its last hour. */
const MINUTES_LEFT = 40;

/** What stands on the realm's first ring, besides the castle's own labor producer on its centre. */
const STANDING: BuildingType[] = [
  BuildingType.ResourceLabor,
  BuildingType.ResourceLabor,
  BuildingType.ResourceLabor,
  BuildingType.ResourceWheat,
  BuildingType.ResourceWheat,
  BuildingType.ResourceWheat,
];
const BARRACKS = 2;

const RESEARCHED = [researchedFact(research.FIELDS_RESEARCH, 1), researchedFact(research.TOOLS_RESEARCH, 2)];

export const dayEndScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const rules = readExpeditionRules(store, 1)!;
  const { endsAt } = dayClock(rules, spire.startsAt);
  if (endsAt === undefined) throw new Error("The spire's game opens outside its season");
  const startsAt = endsAt - MINUTES_LEFT * 60;
  withRealmEconomy(store);
  store.applyFacts([...armyProgressed(store, startsAt), researchRulesFact()] as never);
  return { ...spire, startsAt };
};

export const withRealmEconomy = (store: NativeFactStore) => {
  store.applyFacts([...frontierRates(store), ...RESEARCHED] as never);
  store.applyFacts(realmProducing(store) as never);
};

const productionKey = (store: NativeFactStore, resource: ResourcesIds) => {
  const row = store.get("ResourceProduction", { game_id: 1, entity_id: 7, resource_type: resource });
  return row ? store.wireKeyOf("ResourceProduction", row)! : `1:7:${resource}`;
};

const realmProducing = (store: NativeFactStore): LabFact[] => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const buildings = store.require("StructureBuildings", { game_id: 1, entity_id: 7 });
  const counts = new Map<BuildingType, number>([
    [BuildingType.ResourceLabor, 4],
    [BuildingType.ResourceWheat, 3],
    [BuildingType.ResourceKnightT1, BARRACKS],
  ]);
  const packed = [...counts].reduce<bigint[]>(
    (values, [category, count]) => setBuildingCount(category, values, count),
    [0n, 0n, 0n],
  );
  const plots = getNeighborHexes(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
  const building = (key: string, col: number, row: number, category: BuildingType): LabFact => ({
    model: "Building",
    key,
    value: { game_id: 1, structure_id: "7", inner_col: col, inner_row: row, category, paused: false, labor_paid: "0" },
  });
  return [
    // A City: its second ring opens beside what stands, the two Barracks on it.
    {
      model: "Structure",
      key: store.wireKeyOf("Structure", realm)!,
      value: { ...wire(realm), base: { ...wire(realm.base), level: CITY } },
    },
    building("0x1ac00", BUILDINGS_CENTER[0], BUILDINGS_CENTER[1], BuildingType.ResourceLabor),
    ...STANDING.map((category, index) => building(`0x1ac1${index}`, plots[index]!.col, plots[index]!.row, category)),
    ...Array.from({ length: BARRACKS }, (_, index) =>
      building(`0x1ac2${index}`, BUILDINGS_CENTER[0] + 2, BUILDINGS_CENTER[1] + index, BuildingType.ResourceKnightT1),
    ),
    {
      model: "StructureBuildings",
      key: store.wireKeyOf("StructureBuildings", buildings)!,
      value: {
        ...wire(buildings),
        packed_counts_1: String(packed[0]),
        packed_counts_2: String(packed[1]),
        packed_counts_3: String(packed[2]),
      },
    },
    production(store, ResourcesIds.Labor, 3, true),
    production(store, ResourcesIds.Wheat, 3, false),
    production(store, ResourcesIds.Knight, BARRACKS, false),
  ];
};

const CITY = 1;

const scaled = (perSecond: number) => String(BigInt(Math.round(perSecond * RESOURCE_PRECISION)));

/** The game's rules with Frontier's explore cost, so a 120 bar is six explores. */
const exploreCost = (store: NativeFactStore): LabFact => {
  const row = store.require("SliceRules", { game_id: 1 });
  const rules = wire(row) as { troop_stamina_config: object };
  return {
    model: "SliceRules",
    key: store.wireKeyOf("SliceRules", row)!,
    value: {
      ...rules,
      troop_stamina_config: { ...rules.troop_stamina_config, stamina_explore_stamina_cost: EXPLORE_STAMINA },
    },
  };
};

const frontierRates = (store: NativeFactStore): LabFact[] => [
  exploreCost(store),
  {
    model: "BoardRules",
    key: store.wireKeyOf("BoardRules", store.require("BoardRules", { game_id: 1 }))!,
    value: {
      ...wire(store.require("BoardRules", { game_id: 1 })),
      workshop_rate: scaled(WORKSHOP_RATE),
      output_step_bps: 2500,
    },
  },
  ...Object.entries(REALM_RATES).map(([resource, rate]) => ({
    model: "ResourceRule",
    key: store.wireKeyOf(
      "ResourceRule",
      store.require("ResourceRule", { game_id: 1, resource_type: Number(resource) }),
    )!,
    value: {
      ...wire(store.require("ResourceRule", { game_id: 1, resource_type: Number(resource) })),
      realm_rate: scaled(rate!),
    },
  })),
];

const production = (store: NativeFactStore, resource: MadeResource, buildings: number, castle: boolean): LabFact => {
  const board = store.require("BoardRules", { game_id: 1 });
  const realmRate = (of: ResourcesIds) => store.require("ResourceRule", { game_id: 1, resource_type: of }).realm_rate;
  const base = resource === ResourcesIds.Labor ? board.workshop_rate : realmRate(resource);
  const level = buildingOutputLevel(store, 1, 7, storeBuilding(madeStore(resource)));
  if (level === undefined) throw new Error("The lab's realm has unknown research");
  const boosted = (base * BigInt(10_000 + level * board.output_step_bps)) / 10_000n;
  const rate =
    boosted * BigInt(buildings) + (castle ? realmRate(ResourcesIds.Labor) * BigInt(castleLaborScale(CITY)) : 0n);
  return {
    model: "ResourceProduction",
    key: productionKey(store, resource),
    value: {
      remainder: 0,

      game_id: 1,
      entity_id: 7,
      resource_type: resource,
      building_count: buildings + (castle ? 1 : 0),
      production_rate: String(rate),
      output_amount_left: String(UNLIMITED_OUTPUT),
      last_settled_at: 1,
    },
  };
};

const armyProgressed = (store: NativeFactStore, startsAt: number): LabFact[] => {
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: 201 });
  const wired = wire(army) as { troops: object };
  return [
    {
      model: "ExplorerTroops",
      key: FIXTURE_KEYS.army,
      value: {
        ...wired,
        troops: { ...wired.troops, stamina: { Inline: { amount: "70", settled_at: startsAt, remainder: 0 } } },
      },
    },
    armyProgress(store, Number(army.explorer_id)),
    armyStaminaFact(army.explorer_id, 2),
  ];
};
