import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import {
  disposeActiveGameSyncRuntime,
  installFreshGameSyncRuntime,
  WorldSpatialProjection,
} from "@bibliothecadao/eternum/game-sync";

import { installFixtureGame } from "@/testing/frontier/fixture-game";
import { InGame } from "@/testing/in-game";
import { framePlaces } from "@/three/game-ui/frame-places";

import { FrameMinimap } from "./frame-minimap";

const root = createRoot(document.createElement("div"));
afterEach(() => {
  act(() => root.render(null));
  disposeActiveGameSyncRuntime();
});

it("stands the minimap once the map holds something to draw on it, never as an empty card", () => {
  window.history.replaceState({}, "", "/g/0xa1/1/map");
  const store = installFixtureGame();
  const show = (key: string) =>
    act(() =>
      root.render(
        <InGame key={key} store={store}>
          <FrameMinimap layer={0} rules={store.require("SettlementRules", { game_id: 1 })} />
        </InGame>,
      ),
    );
  const sync = installFreshGameSyncRuntime();
  show("before the map is read");
  expect(framePlaces.partIn("minimap")).toBeNull();

  const read = new WorldSpatialProjection({ store, bucketSize: 4 });
  read.start();
  vi.spyOn(sync, "getWorldSpatialProjection").mockReturnValue(read);
  show("once it is");
  expect(framePlaces.partIn("minimap")).not.toBeNull();
  read.dispose();
});
