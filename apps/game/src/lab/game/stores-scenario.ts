import { getBuildingCosts, getBuildingQuantity, ResourceManager, setBuildingCount } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  BUILDINGS_CENTER,
  BuildingType,
  castleLaborScale,
  getNeighborHexes,
  RealmLevels,
  ResourcesIds,
  RESOURCE_PRECISION,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";

import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { FRONTIER_STORES, MADE_STORES, storeBuilding } from "@/ui/features/frontier/stores";
import { UNLIMITED_OUTPUT } from "@/testing/frontier/starting-home-facts";
import {
  chainOf,
  keyedAsHeldOnChain,
  rowsOf,
  wire,
  type LabCommand,
  type LabFact,
  type LabScenario,
} from "@/testing/frontier/facts";
import { placeBuilding } from "./actions-scenario";
import { packedCounts } from "./realm-scenario";
import { balancesPaid, spireScenario } from "./spire-scenario";
import { demolish } from "./upkeep-scenario";

const { board, buildings, upgrades } = release.definition.structures;
const HOME = { game_id: 1, entity_id: 7 };
const STANDING = [
  BuildingType.ResourceLabor,
  BuildingType.ResourceLabor,
  BuildingType.ResourceWheat,
  research.BARRACKS,
  research.RANGE,
  research.SCOUTS_LODGE,
];
const HELD = {
  [ResourcesIds.Labor]: board.Some.city_resource_cap,
  [ResourcesIds.Wheat]: 6_000,
  [ResourcesIds.Knight]: 8_000,
  [ResourcesIds.Archer]: 6_000,
  [ResourcesIds.Paladin]: 3_000,
};
const MADE = MADE_STORES.map((kind) => ({ resource: FRONTIER_STORES[kind].resource, building: storeBuilding(kind) }));

type Answer = (command: LabCommand, chain: NativeFactStore, now: number) => LabFact[];

export const storesScenario = (): LabScenario => {
  const spire = spireScenario();
  const store = chainOf(spire);
  const write = (facts: LabFact[]) => store.applyFacts(facts.map(keyedAsHeldOnChain) as never);
  write([...releaseRules(), ...cityStanding(store)]);
  write(standingMakes(store, spire.startsAt));
  const answers: Record<string, Answer> = {
    CreateBuilding: buildAndPay,
    DestroyBuilding: demolishAndRefund,
    LevelUp: raiseAndPay,
  };
  return {
    ...spire,
    store,
    later: (chain, now, hours) => [...settled(chain, now + hours * 3_600), ...standingMakes(chain, now)],
    answer: (command, chain, now) => (answers[command.kind] ?? spire.answer)(command, chain, now),
  };
};

const row = (model: string, value: unknown): LabFact => ({ model, key: "0x1", value: wire(value) });

const releaseRules = (): LabFact[] => [
  row("BoardRules", { game_id: 1, ...board.Some }),
  ...upgrades.map(({ costs }, index) => row("UpgradeRecipe", { game_id: 1, level: index + 1, costs })),
  ...buildings.map(({ category, rule }) => row("BuildingRule", { ...rule, category, game_id: 1 })),
  ...release.definition.resources.resources.map((rule) => row("ResourceRule", { ...rule, game_id: 1 })),
  ...release.definition.resources.production.map(({ resource_type, recipe }) =>
    row("ProductionRecipe", { ...recipe, resource_type, game_id: 1 }),
  ),
];

const cityStanding = (store: NativeFactStore): LabFact[] => {
  const realm = store.require("Structure", HOME);
  const [col, innerRow] = BUILDINGS_CENTER;
  const plots = [{ col, row: innerRow }, ...getNeighborHexes(col, innerRow)];
  const standing = [BuildingType.ResourceLabor, ...STANDING];
  return [
    row("Structure", { ...realm, base: { ...realm.base, level: RealmLevels.City } }),
    row("ResourceWeight", { ...HOME, capacity: UNLIMITED_OUTPUT, weight: 0n }),
    row("StructureBuildings", { ...store.require("StructureBuildings", HOME), ...packedCounts(standing) }),
    ...standing.map((category, index) =>
      row("Building", {
        game_id: 1,
        structure_id: 7,
        inner_col: plots[index]!.col,
        inner_row: plots[index]!.row,
        category,
        paused: false,
        labor_paid: 0,
      }),
    ),
    ...Object.entries(HELD).map(([resource, amount]) =>
      row("ResourceBalance", {
        ...HOME,
        resource_type: Number(resource),
        balance: BigInt(amount) * RESOURCE_PRECISION_BIGINT,
      }),
    ),
  ];
};

const standingMakes = (chain: NativeFactStore, now: number): LabFact[] => {
  const { base } = chain.require("Structure", HOME);
  return MADE.map(({ resource, building }) => {
    const labor = resource === ResourcesIds.Labor;
    const { realm_rate } = chain.require("ResourceRule", { game_id: 1, resource_type: resource });
    const standing = getBuildingQuantity(HOME.entity_id, building, chain, HOME.game_id);
    const each = labor ? chain.require("BoardRules", { game_id: 1 }).workshop_rate : realm_rate;
    const castle = labor ? realm_rate * BigInt(castleLaborScale(base.level)) - each : 0n;
    return row("ResourceProduction", {
      ...HOME,
      resource_type: resource,
      building_count: standing,
      production_rate: each * BigInt(standing) + castle,
      output_amount_left: UNLIMITED_OUTPUT,
      last_settled_at: now,
      remainder: 0,
    });
  });
};

const settled = (chain: NativeFactStore, now: number): LabFact[] => {
  const home = new ResourceManager(chain, HOME.entity_id, HOME.game_id);
  return MADE.map(({ resource }) =>
    row("ResourceBalance", {
      ...HOME,
      resource_type: resource,
      balance: BigInt(home.balanceWithProduction(now, resource)!.balance),
    }),
  );
};

const settledThen = (
  chain: NativeFactStore,
  now: number,
  change: (settledChain: NativeFactStore) => LabFact[],
): LabFact[] => {
  const after = new NativeFactStore();
  after.applyFacts(rowsOf(chain) as never);
  const applied: LabFact[] = [];
  const apply = (facts: LabFact[]) => {
    const keyed = facts.map(keyedAsHeldOnChain);
    after.applyFacts(keyed as never);
    applied.push(...keyed);
  };
  apply(settled(chain, now));
  apply(change(after));
  apply(standingMakes(after, now));
  return applied;
};

const counted = (chain: NativeFactStore, category: BuildingType, change: number): LabFact => {
  const held = chain.require("StructureBuildings", HOME);
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    category,
    [held.packed_counts_1, held.packed_counts_2, held.packed_counts_3],
    getBuildingQuantity(HOME.entity_id, category, chain, HOME.game_id) + change,
  );
  return row("StructureBuildings", { ...held, packed_counts_1, packed_counts_2, packed_counts_3 });
};

const laborMoved = (chain: NativeFactStore, amount: bigint) =>
  balancesPaid(chain, BigInt(HOME.entity_id), [{ resource: ResourcesIds.Labor, amount }]);

const buildAndPay: Answer = (command, chain, now) =>
  settledThen(chain, now, (after) => {
    const placed = placeBuilding(command, chain, now)[0]!;
    const { category } = placed.value as { category: BuildingType };
    const [{ amount }] = getBuildingCosts(HOME.entity_id, chain, category)!;
    const paid = BigInt(Math.round(amount * RESOURCE_PRECISION));
    return [
      row("Building", { ...(placed.value as object), labor_paid: paid }),
      counted(after, category, 1),
      ...laborMoved(after, paid),
    ];
  });

const demolishAndRefund: Answer = (command, chain, now) =>
  settledThen(chain, now, (after) => {
    const [gone] = demolish(command, chain);
    const building = [...chain.inGame("Building", 1)].find((held) => chain.wireKeyOf("Building", held) === gone!.key)!;
    const refund = (building.labor_paid * BigInt(board.Some.demolition_refund_bps)) / 10_000n;
    const fewer = counted(after, building.category, -1);
    after.applyFacts([keyedAsHeldOnChain(fewer)] as never);
    const held = after.require("ResourceBalance", { ...HOME, resource_type: ResourcesIds.Labor }).balance;
    const limit = new ResourceManager(after, HOME.entity_id, HOME.game_id).storeLimit(ResourcesIds.Labor)!;
    const room = limit > held ? limit - held : 0n;
    return [gone!, fewer, ...laborMoved(after, -(refund < room ? refund : room))];
  });

const raiseAndPay: Answer = (_command, chain, now) =>
  settledThen(chain, now, (after) => {
    const realm = after.require("Structure", HOME);
    const level = realm.base.level + 1;
    const { costs } = after.require("UpgradeRecipe", { game_id: 1, level });
    return [
      row("Structure", { ...realm, base: { ...realm.base, level } }),
      ...balancesPaid(
        after,
        BigInt(HOME.entity_id),
        costs.map(({ resource_type, amount }) => ({ resource: resource_type, amount })),
      ),
    ];
  });
