import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  BLITZ_BUILDING_TYPES,
  blitzBuildingsName,
  BUILDINGS_CENTER,
  BuildingType,
  formatCharge,
  formatRate,
  formatWait,
  getHexDistance,
  rankName,
  resourceName,
  ResourcesIds,
} from "@bibliothecadao/types";
import { getBuildingCosts, type GameClient } from "@bibliothecadao/eternum";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { InGame } from "@/testing/in-game";
import { shortfallLine } from "@/ui/design-system/kit/reasons";
import { words } from "@/ui/design-system/kit/words";
import { resourcePriceKind } from "@/ui/design-system/kit/price-faces";
import {
  AN_ARMY_LINE,
  BASE_REALM_ID,
  type BlitzBase,
  installBlitzBase,
  RAISED_MINES,
  type StandingBuilding,
  TWO_FARMS_AND_A_MINE,
} from "../../../../testing/frontier/blitz-base-fixture";
import { installLabGame } from "../../../../testing/frontier/fixture-game";
import { nonEmpty } from "../../../../testing/non-empty";
import { BaseSheet } from "./base-sheet";

let unmount = () => {};

beforeEach(() => useUIStore.setState({ isSpectating: false, selectedBuildingHex: null, draggedPlots: [] }));
afterEach(() => {
  unmount();
  disposeGameSyncSession();
});

const openBase = (
  labor: number,
  {
    level = 0,
    essence = 0,
    buildings = TWO_FARMS_AND_A_MINE,
    orders,
    stock = {},
  }: Partial<BlitzBase> & { essence?: number; stock?: Partial<Record<ResourcesIds, number>> } = {},
) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(
    store,
    { [ResourcesIds.Labor]: labor, [ResourcesIds.Essence]: essence, ...stock },
    { level, buildings, orders },
  );
  const placeBuildings = vi.fn((_order: { hexes: { col: number; row: number }[] }) =>
    Promise.resolve({ transaction_hash: "0x1" }),
  );
  const raiseBuilding = vi.fn((_order: unknown) => Promise.resolve({ transaction_hash: "0x1" }));
  const orderTroops = vi.fn((_order: unknown) => Promise.resolve({ transaction_hash: "0x1" }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    actions: { placeBuildings, raiseBuilding, orderTroops },
    waitForAction: () => Promise.resolve({ hash: "0x1", block: 9, status: "SUCCEEDED" }),
  } as unknown as GameClient);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <InGame store={store}>
        <BaseSheet realm={store.require("Structure", { game_id: 1, entity_id: BASE_REALM_ID })} onClose={() => {}} />
      </InGame>,
    ),
  );
  unmount = () => {
    act(() => root.unmount());
    host.remove();
  };
  const cards = () => [...host.querySelectorAll<HTMLElement>("[data-base-building]")];
  const card = (building: BuildingType) => cards().find((each) => each.dataset.baseBuilding === String(building))!;
  const choose = (building: BuildingType) =>
    act(() => (card(building).querySelector("button") ?? card(building)).click());
  const build = () => [...host.querySelectorAll("button")].find((button) => button.textContent === words.build);
  const row = (building: BuildingType) => host.querySelector<HTMLElement>(`[data-line-level="${building}"]`)!;
  const raise = (building: BuildingType) => row(building).querySelector("button");
  const button = (word: string) => [...host.querySelectorAll("button")].find((each) => each.textContent === word);
  const openOrder = () => {
    if (!host.querySelector(`[data-line-level="${BuildingType.ResourceKnightT2}"]`))
      choose(BuildingType.ResourceKnightT1);
    const make = [...row(BuildingType.ResourceKnightT2).querySelectorAll("button")].find(
      (each) => each.textContent === words.troopOrder.make,
    )!;
    act(() => make.click());
  };
  return {
    store,
    host,
    cards,
    card,
    choose,
    build,
    row,
    raise,
    button,
    openOrder,
    placeBuildings,
    raiseBuilding,
    orderTroops,
  };
};

const CITY = 1;
const KINGDOM = 2;
const COLD_IRON_MINE = { col: 10, row: 11 };
const fromCastle = (plot: { col: number; row: number }) =>
  getHexDistance({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, plot);

it("shows the ten buildings with their copies and what they make together a minute", () => {
  const { host, cards, card } = openBase(1_500);
  expect(cards().map((each) => Number(each.dataset.baseBuilding))).toEqual([...BLITZ_BUILDING_TYPES]);
  expect(card(BuildingType.ResourceWheat).textContent).toContain(words.shop.packCount(2));
  expect(card(BuildingType.ResourceWheat).textContent).toContain("+960/min");
  expect(card(BuildingType.ResourceColdIron).textContent).toContain("+120/min");
  expect(card(BuildingType.ResourceWood).textContent).not.toContain("/min");
  expect(card(BuildingType.ResourceWood).textContent).toContain(resourceName(ResourcesIds.Wood, false));
  expect(host.textContent).toContain("3 / 6");
});

it("counts a Workshop and its labor without the castle's own", () => {
  const { card } = openBase(1_500, { buildings: [[BuildingType.ResourceLabor, 11, 10]] });
  expect(card(BuildingType.ResourceLabor).textContent).toContain(words.shop.packCount(1));
  expect(card(BuildingType.ResourceLabor).textContent).toContain("+240/min");
});

it("stands a ghost on the board only for a building the stock can pay", () => {
  const rich = openBase(1_500);
  rich.choose(BuildingType.ResourceWood);
  expect(useUIStore.getState().previewBuilding?.type).toBe(BuildingType.ResourceWood);
  unmount();
  const poor = openBase(0);
  poor.choose(BuildingType.ResourceWood);
  expect(useUIStore.getState().previewBuilding).toBeNull();
});

it("sends the chosen building to the nearest open plot", async () => {
  const { choose, build, placeBuildings } = openBase(1_500, { level: CITY });
  expect(build()).toBeUndefined();
  choose(BuildingType.ResourceWood);
  await act(async () => build()!.click());
  expect(placeBuildings).toHaveBeenCalledTimes(1);
  expect(placeBuildings.mock.calls[0][0]).toMatchObject({
    structureId: BASE_REALM_ID,
    buildingType: BuildingType.ResourceWood,
  });
  expect(fromCastle(placeBuildings.mock.calls[0][0].hexes[0]!)).toBe(1);
});

it("sends the chosen building to the plot the player tapped", async () => {
  const tapped = { structureId: BASE_REALM_ID, innerCol: 11, innerRow: 11 };
  useUIStore.setState({ selectedBuildingHex: tapped });
  const { choose, build, placeBuildings } = openBase(1_500);
  choose(BuildingType.ResourceWood);
  await act(async () => build()!.click());
  expect(placeBuildings.mock.calls[0][0]).toMatchObject({ hexes: [{ col: 11, row: 11 }] });
});

const OPEN_RING = [8, 9, 10, 11, 12]
  .flatMap((col) => [8, 9, 10, 11, 12].map((row) => ({ col, row })))
  .filter((plot) => fromCastle(plot) === 1)
  .filter((plot) => !TWO_FARMS_AND_A_MINE.some(([, col, row]) => col === plot.col && row === plot.row));

const drag = (plots: { col: number; row: number }[]) => act(() => useUIStore.setState({ draggedPlots: plots }));

it("builds every free plot a drag passed in one order, its foot and button counting them", async () => {
  const { host, choose, button, placeBuildings } = openBase(1_000_000);
  choose(BuildingType.ResourceWheat);
  drag(OPEN_RING);
  expect(OPEN_RING).toHaveLength(3);
  expect(useUIStore.getState().previewBuilding?.plots).toEqual(OPEN_RING);
  const foot = host.querySelector("[data-build-chosen]")!;
  expect(foot.querySelector("[data-chosen-name]")!.textContent).toBe(blitzBuildingsName(BuildingType.ResourceWheat, 3));
  expect(foot.querySelector("[data-gives]")!.textContent).toBe(formatRate(3 * 8));
  await act(async () => button(words.buildCount(3))!.click());
  expect(placeBuildings.mock.calls).toEqual([[expect.objectContaining({ hexes: OPEN_RING })]]);
});

it("takes no more plots in a drag than the stock pays for, each copy at its risen price", async () => {
  const priced = openBase(0);
  const twoFarms = getBuildingCosts(BASE_REALM_ID, priced.store, BuildingType.ResourceWheat, 2)![0]!.amount;
  unmount();
  const { choose, button, placeBuildings } = openBase(twoFarms);
  choose(BuildingType.ResourceWheat);
  drag(OPEN_RING);
  expect(useUIStore.getState().previewBuilding?.plots).toEqual(OPEN_RING.slice(0, 2));
  await act(async () => button(words.buildCount(2))!.click());
  expect(placeBuildings.mock.calls).toEqual([[expect.objectContaining({ hexes: OPEN_RING.slice(0, 2) })]]);
});

it("prices one copy at its full price when every plot is taken", () => {
  const full: StandingBuilding[] = [
    ...TWO_FARMS_AND_A_MINE,
    ...OPEN_RING.map(({ col, row }): StandingBuilding => [BuildingType.ResourceWheat, col, row]),
  ];
  const { store, host, choose } = openBase(1_500, { buildings: full });
  choose(BuildingType.ResourceWheat);
  const oneFarm = getBuildingCosts(BASE_REALM_ID, store, BuildingType.ResourceWheat, 1)!;
  const foot = host.querySelector("[data-build-chosen]")!;
  const labels = [...foot.querySelectorAll("[role='img']")].map((each) => each.getAttribute("aria-label") ?? "");
  for (const { amount } of nonEmpty(oneFarm.filter((cost) => cost.amount > 0)))
    expect(labels.some((label) => label.startsWith(`${formatCharge(amount)} `))).toBe(true);
  expect(foot.querySelector("[data-chosen-name]")!.textContent).toBe(blitzBuildingsName(BuildingType.ResourceWheat, 1));
});

it("sends nothing for a building the stock cannot pay", async () => {
  const { host, choose, build, placeBuildings } = openBase(0);
  choose(BuildingType.ResourceWheat);
  expect(build()).toBeUndefined();
  const refused = host.querySelector<HTMLButtonElement>('button[data-tone="bad"]')!;
  await act(async () => refused.click());
  expect(placeBuildings).toHaveBeenCalledTimes(0);
});

it("opens a mine's line on its two levels and raises the mine nearest the castle", async () => {
  const { card, choose, row, raise, raiseBuilding } = openBase(1_500, {
    level: KINGDOM,
    essence: 600,
    buildings: [...TWO_FARMS_AND_A_MINE, [BuildingType.ResourceColdIron, 12, 10]],
  });
  expect(card(BuildingType.ResourceColdIron).dataset.canRaise).toBe("true");
  choose(BuildingType.ResourceColdIron);
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(words.shop.packCount(2));
  expect(row(BuildingType.ResourceAdamantine).textContent).toContain(words.shop.packCount(0));
  expect(raise(BuildingType.ResourceAdamantine)).toBeNull();
  await act(async () => raise(BuildingType.ResourceColdIron)!.click());
  expect(raiseBuilding.mock.calls).toEqual([[{ structureId: BASE_REALM_ID, hex: COLD_IRON_MINE }]]);
});

it("builds a material mine from the City, and names the City before it", async () => {
  const stock = { [ResourcesIds.Wheat]: 1_000, [ResourcesIds.Wood]: 1_000 };
  const settlement = openBase(1_500, { buildings: [], stock });
  settlement.choose(BuildingType.ResourceColdIron);
  expect(settlement.build()).toBeUndefined();
  expect(settlement.host.querySelector('button[data-tone="bad"]')!.textContent).toContain(
    words.requiresRank(rankName(CITY)),
  );
  unmount();
  const city = openBase(1_500, { level: CITY, buildings: [], stock });
  city.choose(BuildingType.ResourceColdIron);
  await act(async () => city.build()!.click());
  expect(city.placeBuildings.mock.calls[0][0]).toMatchObject({ buildingType: BuildingType.ResourceColdIron });
});

it("opens the line of a mine tapped on the board", () => {
  useUIStore.setState({
    selectedBuildingHex: { structureId: BASE_REALM_ID, innerCol: COLD_IRON_MINE.col, innerRow: COLD_IRON_MINE.row },
  });
  const { row } = openBase(1_500, { level: CITY, essence: 600 });
  expect(row(BuildingType.ResourceColdIron).dataset.selected).toBe("true");
  expect(row(BuildingType.ResourceAdamantine).dataset.selected).toBeUndefined();
});

it.each([
  ["with a mine standing", TWO_FARMS_AND_A_MINE],
  ["with none", []],
])("names each level's castle on the row it opens, %s", (_, buildings) => {
  const { card, choose, row, raise } = openBase(1_500, { essence: 600, buildings });
  expect(card(BuildingType.ResourceColdIron).dataset.canRaise).toBeUndefined();
  choose(BuildingType.ResourceColdIron);
  expect(raise(BuildingType.ResourceColdIron)).toBeNull();
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(rankName(CITY));
  expect(row(BuildingType.ResourceAdamantine).textContent).toContain(rankName(KINGDOM));
});

it("grays the levels with none standing, never the one Build makes", () => {
  const { choose, row } = openBase(1_500, { buildings: [] });
  choose(BuildingType.ResourceColdIron);
  expect(row(BuildingType.ResourceColdIron).getAttribute("aria-disabled")).not.toBe("true");
  expect(row(BuildingType.ResourceAdamantine).getAttribute("aria-disabled")).toBe("true");
});

it("does not raise a mine the stock cannot pay", () => {
  const { choose, raise } = openBase(1_500, { level: KINGDOM, essence: 599 });
  choose(BuildingType.ResourceColdIron);
  expect(raise(BuildingType.ResourceColdIron)!.disabled).toBe(true);
  expect(raise(BuildingType.ResourceColdIron)!.textContent).toContain(
    shortfallLine({ kind: "short", of: resourcePriceKind(ResourcesIds.Essence), held: 599, need: 600 }),
  );
});

it("shows what each level of a line makes, and the copies of them all", () => {
  const { card, choose, row } = openBase(1_500, { level: KINGDOM, buildings: RAISED_MINES });
  const coldIron = card(BuildingType.ResourceColdIron);
  expect(coldIron.textContent).toContain(words.shop.packCount(3));
  expect(coldIron.textContent).toContain("+240/min");
  expect(coldIron.textContent).toContain("+120/min");
  choose(BuildingType.ResourceColdIron);
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(words.shop.packCount(2));
  expect(row(BuildingType.ResourceAdamantine).textContent).toContain(words.shop.packCount(1));
});

it("warns that raising a level's last building stops what it makes", () => {
  const { choose, row } = openBase(1_500, { level: KINGDOM, essence: 600, buildings: TWO_FARMS_AND_A_MINE });
  choose(BuildingType.ResourceColdIron);
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(
    words.buildingLine.lastOne(resourceName(ResourcesIds.ColdIron, false)),
  );
});

it("says what the next castle opens, with its price", () => {
  const { host } = openBase(5_000);
  const next = [...host.querySelectorAll("button")].find((button) => button.textContent === rankName(CITY))!;
  act(() => next.click());
  expect(host.querySelector("[data-build-chosen]")!.textContent).toContain(words.buildingLine.opens([2]));
});

const FOR_FORTY = { [ResourcesIds.Knight]: 95, [ResourcesIds.ColdIron]: 100 };

it("orders every level 2 troop the stock can pay, by whole batches of ten", async () => {
  const { button, openOrder, orderTroops } = openBase(0, { level: CITY, buildings: AN_ARMY_LINE, stock: FOR_FORTY });
  openOrder();
  await act(async () => button(words.troopOrder.makeCount(40))!.click());
  expect(orderTroops.mock.calls).toEqual([[{ structureId: BASE_REALM_ID, troop: ResourcesIds.KnightT2, batches: 4 }]]);
});

it("says first that two troops of the level below become one ordered troop, and counts no buildings in its head", () => {
  const { host, openOrder } = openBase(0, { level: CITY, buildings: AN_ARMY_LINE, stock: FOR_FORTY });
  openOrder();
  const order = host.querySelector("[data-troop-order]")!;
  const becomes = order.firstElementChild!;
  expect(becomes.matches("[data-order-becomes]")).toBe(true);
  expect(becomes.textContent).toBe(
    `2${resourceName(ResourcesIds.Knight, false, 2)}→1${resourceName(ResourcesIds.KnightT2, false, 1)}`,
  );
  expect(order.closest("[data-kit-sheet]")!.textContent).not.toContain(words.shop.packCount(1));
});

it("names what the first ten troops lack, and orders none", () => {
  const { host, openOrder, orderTroops } = openBase(0, {
    level: CITY,
    buildings: AN_ARMY_LINE,
    stock: { ...FOR_FORTY, [ResourcesIds.ColdIron]: 1 },
  });
  openOrder();
  const refused = host.querySelector<HTMLButtonElement>('button[data-tone="bad"]')!;
  expect(refused.textContent).toContain(words.needsHave("1.2", resourceName(ResourcesIds.ColdIron, false), "1"));
  act(() => refused.click());
  expect(orderTroops).toHaveBeenCalledTimes(0);
});

it("shows what is left of a running order, its rate and its time, on the row and on the order", () => {
  const { host, choose, row, openOrder } = openBase(0, {
    level: CITY,
    buildings: AN_ARMY_LINE,
    stock: FOR_FORTY,
    orders: { [ResourcesIds.KnightT2]: 800 },
  });
  choose(BuildingType.ResourceKnightT1);
  expect(row(BuildingType.ResourceKnightT2).textContent).toContain(words.troopOrder.left(800));
  expect(row(BuildingType.ResourceKnightT2).textContent).toContain(formatRate(20));
  openOrder();
  const running = host.querySelector("[data-order-running]")!.textContent;
  expect(running).toContain(words.troopOrder.left(800));
  expect(running).toContain(formatWait(40));
});

it("makes nothing at a level 2 building before an order, and never asks for one at level 1", () => {
  const { choose, row } = openBase(0, { level: CITY, buildings: AN_ARMY_LINE, stock: FOR_FORTY });
  choose(BuildingType.ResourceKnightT1);
  expect(row(BuildingType.ResourceKnightT2).textContent).not.toContain("/min");
  expect(row(BuildingType.ResourceKnightT1).textContent).toContain("/min");
  expect(row(BuildingType.ResourceKnightT1).textContent).not.toContain(words.troopOrder.make);
});
