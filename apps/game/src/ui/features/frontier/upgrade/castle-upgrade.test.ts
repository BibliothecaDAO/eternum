import { setBlockTimestampSource, setBuildingCount } from "@bibliothecadao/eternum";
import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { formatHeldAgainst, RealmLevels, ResourcesIds, RESOURCE_PRECISION } from "@bibliothecadao/types";
import { afterEach, expect, it } from "vitest";

import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { wire } from "@/testing/frontier/facts";
import { PRICE_FACES } from "@/ui/design-system/kit/price-faces";
import { reasonLine, shortfallLine } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { buildRefusal } from "@/ui/features/settlement/construction/build-refusal";
import { frontierDay } from "../deploy/deploy-fixture";
import { realmStock } from "../hud/army-order";
import { castleUpgradeCost } from "./castle-upgrade";

const { board, upgrades } = release.definition.structures;
const CITADEL_STORE = board.Some.kingdom_resource_cap;
const EMPIRE_PRICE = Number(upgrades[RealmLevels.Empire - 1]!.costs[0]!.amount) / RESOURCE_PRECISION;
const HOME = { game_id: 1, entity_id: 7 };
const NOW = 350;

afterEach(() => setBlockTimestampSource(null));

const citadelHolding = (labor: number, stables = 0) => {
  const { store, row } = frontierDay(RealmLevels.Kingdom);
  const counts = setBuildingCount(research.DONKEY_STABLE, [0n, 0n, 0n, 0n], stables);
  const stock = { ...HOME, resource_type: ResourcesIds.Labor };
  store.applyFacts([
    { model: "ResourceBalance", key: "0x7b17", value: { ...stock, balance: String(labor * RESOURCE_PRECISION) } },
    {
      model: "ResourceProduction",
      key: "0x7c17",
      value: {
        ...stock,
        building_count: 1,
        production_rate: String(RESOURCE_PRECISION),
        output_amount_left: String((1n << 128n) - 1n),
        last_settled_at: NOW,
        remainder: 0,
      },
    },
    {
      model: "StructureBuildingsMore",
      key: "0x7100",
      value: wire({ ...HOME, packed_counts_4: counts[3] }),
    },
  ] as never);
  return { store, row };
};

const castleLine = ({ store, row }: ReturnType<typeof citadelHolding>) => {
  const levelUp = { requirements: [{ resource: ResourcesIds.Labor, amount: EMPIRE_PRICE }], refusal: undefined };
  const { refusal } = castleUpgradeCost(store, row, levelUp as never, NOW);
  return refusal && reasonLine(refusal.reason);
};

const overTheStore = (need: number, limit: number) => {
  const pair = formatHeldAgainst(limit, need);
  return words.needsOverLimit(pair.need, PRICE_FACES.labor.word, pair.held);
};

it("says a full store cannot hold the castle's price, never a wait that does not end", () => {
  expect(castleLine(citadelHolding(CITADEL_STORE))).toBe(overTheStore(EMPIRE_PRICE, CITADEL_STORE));
});

it("waits for the castle's price once stables can hold it, and refuses nothing once it is held", () => {
  expect(castleLine(citadelHolding(CITADEL_STORE, 3))).toBe(
    shortfallLine({
      kind: "short",
      of: "labor",
      held: CITADEL_STORE,
      need: EMPIRE_PRICE,
      wait: EMPIRE_PRICE - CITADEL_STORE,
    }),
  );
  expect(castleLine(citadelHolding(EMPIRE_PRICE, 3))).toBeUndefined();
});

it("says the same of a building whose price has risen past the store", () => {
  const { store } = citadelHolding(CITADEL_STORE);
  const refusal = buildRefusal({
    cost: [{ resource: ResourcesIds.Labor, amount: CITADEL_STORE * 2 }],
    stockOf: (resource: number) => realmStock(store, HOME.entity_id, resource, NOW),
  } as never)!;
  expect(reasonLine(refusal.reason)).toBe(overTheStore(CITADEL_STORE * 2, CITADEL_STORE));
});

it("checks each part of the castle price against its own store", () => {
  const { store, row } = citadelHolding(1_000);
  const cost = (wheat: number) =>
    castleUpgradeCost(
      store,
      row,
      {
        requirements: [
          { resource: ResourcesIds.Labor, amount: 3_000 },
          { resource: ResourcesIds.Wheat, amount: wheat },
        ],
      } as never,
      NOW,
    ).prices;
  expect(cost(2_000)).toEqual([
    { of: "labor", amount: 3_000, short: true },
    { of: "wheat", amount: 2_000, short: true },
  ]);
  expect(cost(1_000)).toEqual([
    { of: "labor", amount: 3_000, short: true },
    { of: "wheat", amount: 1_000, short: false },
  ]);
});
