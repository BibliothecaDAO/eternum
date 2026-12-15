import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  BLITZ_BUILDING_TYPES,
  BUILDINGS_CENTER,
  BuildingType,
  getHexDistance,
  rankName,
  resourceName,
  ResourcesIds,
} from "@bibliothecadao/types";
import type { GameClient } from "@bibliothecadao/eternum";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { InGame } from "@/testing/in-game";
import { words } from "@/ui/design-system/kit/words";
import {
  BASE_REALM_ID,
  installBlitzBase,
  RAISED_MINES,
  type StandingBuilding,
  TWO_FARMS_AND_A_MINE,
} from "../../../../testing/frontier/blitz-base-fixture";
import { installLabGame } from "../../../../testing/frontier/fixture-game";
import { BaseSheet } from "./base-sheet";

let unmount = () => {};

beforeEach(() => useUIStore.setState({ isSpectating: false, selectedBuildingHex: null }));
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
  }: { level?: number; essence?: number; buildings?: StandingBuilding[] } = {},
) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, { [ResourcesIds.Labor]: labor, [ResourcesIds.Essence]: essence }, { level, buildings });
  const placeBuilding = vi.fn((_order: { hex: { col: number; row: number } }) =>
    Promise.resolve({ transaction_hash: "0x1" }),
  );
  const raiseBuilding = vi.fn((_order: unknown) => Promise.resolve({ transaction_hash: "0x1" }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    actions: { placeBuilding, raiseBuilding },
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
  return { host, cards, card, choose, build, row, raise, placeBuilding, raiseBuilding };
};

const CITY = 1;
const KINGDOM = 2;
const COPPER_MINE = { col: 10, row: 11 };
const fromCastle = (plot: { col: number; row: number }) =>
  getHexDistance({ col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] }, plot);

it("shows the nine buildings with their copies and what they make together a minute", () => {
  const { host, cards, card } = openBase(1_500);
  expect(cards().map((each) => Number(each.dataset.baseBuilding))).toEqual([...BLITZ_BUILDING_TYPES]);
  expect(card(BuildingType.ResourceWheat).textContent).toContain(words.shop.packCount(2));
  expect(card(BuildingType.ResourceWheat).textContent).toContain("+960/min");
  expect(card(BuildingType.ResourceCopper).textContent).toContain("+120/min");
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
  const { choose, build, placeBuilding } = openBase(1_500, { level: CITY });
  expect(build()).toBeUndefined();
  choose(BuildingType.ResourceWood);
  await act(async () => build()!.click());
  expect(placeBuilding).toHaveBeenCalledTimes(1);
  expect(placeBuilding.mock.calls[0][0]).toMatchObject({
    structureId: BASE_REALM_ID,
    buildingType: BuildingType.ResourceWood,
  });
  expect(fromCastle(placeBuilding.mock.calls[0][0].hex)).toBe(1);
});

it("sends the chosen building to the plot the player tapped", async () => {
  const tapped = { structureId: BASE_REALM_ID, innerCol: 11, innerRow: 11 };
  useUIStore.setState({ selectedBuildingHex: tapped });
  const { choose, build, placeBuilding } = openBase(1_500);
  choose(BuildingType.ResourceWood);
  await act(async () => build()!.click());
  expect(placeBuilding.mock.calls[0][0]).toMatchObject({ hex: { col: 11, row: 11 } });
});

it("sends nothing for a building the stock cannot pay", async () => {
  const { host, choose, build, placeBuilding } = openBase(0);
  choose(BuildingType.ResourceWheat);
  expect(build()).toBeUndefined();
  const refused = host.querySelector<HTMLButtonElement>('button[data-tone="bad"]')!;
  await act(async () => refused.click());
  expect(placeBuilding).toHaveBeenCalledTimes(0);
});

it("opens a line on its three levels and raises the mine nearest the castle", async () => {
  const { card, choose, row, raise, raiseBuilding } = openBase(1_500, {
    level: CITY,
    essence: 300,
    buildings: [...TWO_FARMS_AND_A_MINE, [BuildingType.ResourceCopper, 12, 10]],
  });
  expect(card(BuildingType.ResourceCopper).dataset.canRaise).toBe("true");
  choose(BuildingType.ResourceCopper);
  expect(row(BuildingType.ResourceCopper).textContent).toContain(words.shop.packCount(2));
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(words.shop.packCount(0));
  expect(raise(BuildingType.ResourceColdIron)).toBeNull();
  expect(raise(BuildingType.ResourceAdamantine)).toBeNull();
  await act(async () => raise(BuildingType.ResourceCopper)!.click());
  expect(raiseBuilding.mock.calls).toEqual([[{ structureId: BASE_REALM_ID, hex: COPPER_MINE }]]);
});

it("opens the line of a mine tapped on the board", () => {
  useUIStore.setState({
    selectedBuildingHex: { structureId: BASE_REALM_ID, innerCol: COPPER_MINE.col, innerRow: COPPER_MINE.row },
  });
  const { row } = openBase(1_500, { level: CITY, essence: 300 });
  expect(row(BuildingType.ResourceCopper).dataset.selected).toBe("true");
  expect(row(BuildingType.ResourceColdIron).dataset.selected).toBeUndefined();
});

it.each([
  ["with a mine standing", TWO_FARMS_AND_A_MINE],
  ["with none", []],
])("names each level's castle on the row it opens, %s", (_, buildings) => {
  const { card, choose, row, raise } = openBase(1_500, { essence: 300, buildings });
  expect(card(BuildingType.ResourceCopper).dataset.canRaise).toBeUndefined();
  choose(BuildingType.ResourceCopper);
  expect(raise(BuildingType.ResourceCopper)).toBeNull();
  expect(row(BuildingType.ResourceCopper).textContent).not.toContain(rankName(CITY));
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(rankName(CITY));
  expect(row(BuildingType.ResourceAdamantine).textContent).toContain(rankName(KINGDOM));
});

it("grays the levels with none standing, never the one Build makes", () => {
  const { choose, row } = openBase(1_500, { buildings: [] });
  choose(BuildingType.ResourceCopper);
  expect(row(BuildingType.ResourceCopper).getAttribute("aria-disabled")).not.toBe("true");
  expect(row(BuildingType.ResourceColdIron).getAttribute("aria-disabled")).toBe("true");
  expect(row(BuildingType.ResourceAdamantine).getAttribute("aria-disabled")).toBe("true");
});

it("does not raise a mine the stock cannot pay", () => {
  const { choose, raise } = openBase(1_500, { level: CITY, essence: 299 });
  choose(BuildingType.ResourceCopper);
  expect(raise(BuildingType.ResourceCopper)!.disabled).toBe(true);
});

it("shows what each level of a line makes, and the copies of them all", () => {
  const { card, choose, row } = openBase(1_500, { level: KINGDOM, buildings: RAISED_MINES });
  const copper = card(BuildingType.ResourceCopper);
  expect(copper.textContent).toContain(words.shop.packCount(3));
  expect(copper.textContent).toContain("+240/min");
  expect(copper.textContent).toContain("+120/min");
  choose(BuildingType.ResourceCopper);
  expect(row(BuildingType.ResourceCopper).textContent).toContain(words.shop.packCount(2));
  expect(row(BuildingType.ResourceColdIron).textContent).toContain(
    words.buildingLine.lastOne(resourceName(ResourcesIds.ColdIron, false)),
  );
});

it("says what the next castle opens, with its price", () => {
  const { host } = openBase(5_000);
  const next = [...host.querySelectorAll("button")].find((button) => button.textContent === rankName(CITY))!;
  act(() => next.click());
  expect(host.querySelector("[data-build-chosen]")!.textContent).toContain(words.buildingLine.opensMines([2]));
});
