import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { ResourcesIds } from "@bibliothecadao/types";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { disposeGameSyncSession } from "@/sync/active-game-client";
import { BASE_REALM_ID, installBlitzBase } from "@/testing/frontier/blitz-base-fixture";
import { installLabGame } from "@/testing/frontier/fixture-game";
import { InGame } from "@/testing/in-game";
import { StockStrip } from "./stock-strip";

let unmount = () => {};
afterEach(() => {
  unmount();
  disposeGameSyncSession();
});

const openStrip = (isSpectating: boolean) => {
  const store = installLabGame("blitz", false);
  installBlitzBase(
    store,
    {
      [ResourcesIds.Wheat]: 980,
      [ResourcesIds.Fish]: 11_200,
      [ResourcesIds.Labor]: 1_500,
      [ResourcesIds.Essence]: 0,
      [ResourcesIds.Coal]: 232,
    },
    { level: 0, buildings: [] },
  );
  useUIStore.setState({ lastControlledStructureEntityId: BASE_REALM_ID, isSpectating });
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <InGame store={store}>
        <StockStrip />
      </InGame>,
    ),
  );
  unmount = () => act(() => root.unmount());
  return [...host.querySelectorAll<HTMLElement>("[data-stock]")].map((each) => [
    Number(each.dataset.stock),
    each.textContent,
  ]);
};

it("shows the wheat, fish, labor and essence the player holds", () => {
  expect(openStrip(false)).toEqual([
    [ResourcesIds.Wheat, "980"],
    [ResourcesIds.Fish, "11.2K"],
    [ResourcesIds.Labor, "1.5K"],
    [ResourcesIds.Essence, "0"],
  ]);
});

it("shows a watcher nothing", () => {
  expect(openStrip(true)).toEqual([]);
});
