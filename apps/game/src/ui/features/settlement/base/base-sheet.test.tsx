import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BLITZ_BUILDING_TYPES, BuildingType, ResourcesIds } from "@bibliothecadao/types";
import type { GameClient } from "@bibliothecadao/eternum";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { InGame } from "@/testing/in-game";
import { words } from "@/ui/design-system/kit/words";
import { BASE_REALM_ID, installBlitzBase } from "../../../../testing/frontier/blitz-base-fixture";
import { installLabGame } from "../../../../testing/frontier/fixture-game";
import { BaseSheet } from "./base-sheet";

let unmount = () => {};

beforeEach(() => useUIStore.setState({ isSpectating: false, selectedBuildingHex: null, useSimpleCost: false }));
afterEach(() => {
  unmount();
  disposeGameSyncSession();
});

const openBase = (labor: number) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(store, { [ResourcesIds.Labor]: labor });
  const placeBuilding = vi.fn((_order: unknown) => Promise.resolve({ transaction_hash: "0x1" }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    actions: { placeBuilding },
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
  return { host, cards, card, choose, build, placeBuilding };
};

it("shows the nine buildings with their copies and what they make together a minute", () => {
  const { host, cards, card } = openBase(1_500);
  expect(cards().map((each) => Number(each.dataset.baseBuilding))).toEqual([...BLITZ_BUILDING_TYPES]);
  expect(card(BuildingType.ResourceWheat).textContent).toContain(words.shop.packCount(2));
  expect(card(BuildingType.ResourceWheat).textContent).toContain("+960/min");
  expect(card(BuildingType.ResourceCopper).textContent).toContain("+120/min");
  expect(card(BuildingType.ResourceWood).textContent).not.toContain("/min");
  expect(host.textContent).toContain("3 / 6");
});

it("sends the chosen building to the nearest open plot", async () => {
  const { choose, build, placeBuilding } = openBase(1_500);
  expect(build()).toBeUndefined();
  choose(BuildingType.ResourceWood);
  await act(async () => build()!.click());
  expect(placeBuilding).toHaveBeenCalledTimes(1);
  expect(placeBuilding.mock.calls[0][0]).toMatchObject({
    structureId: BASE_REALM_ID,
    buildingType: BuildingType.ResourceWood,
  });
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
