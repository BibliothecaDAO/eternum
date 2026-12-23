// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { TileOccupier } from "@bibliothecadao/types";

const world = vi.hoisted(() => ({ structures: [] as unknown[] }));

vi.mock("@/hooks/context/game-context", () => ({ useGame: () => ({ setup: { store: {} } }) }));
vi.mock("@/hooks/helpers/use-query", () => ({ useQuery: () => ({ isMapView: true }) }));
vi.mock("@/hooks/use-fact-view", () => ({ useFactView: () => new Map() }));
vi.mock("@/config/game-modes/use-game-mode-config", () => ({ useGameModeConfig: () => ({ id: "frontier" }) }));
vi.mock("@bibliothecadao/eternum/game-sync", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getActiveGameSyncRuntime: () => ({
    getWorldSpatialProjection: () => ({
      getTiles: () => [],
      getStructures: () => world.structures,
      subscribeTiles: () => () => {},
      subscribeStructures: () => () => {},
    }),
  }),
}));

import { framePlaces } from "@/three/game-ui/frame-places";

import { FrameMinimap } from "./frame-minimap";

const root = createRoot(document.createElement("div"));
afterEach(() => act(() => root.render(null)));

const REALM = {
  kind: "structure",
  spatialId: "entity:7",
  entityId: 7,
  hexCoords: { alt: false, col: 2790, row: 8850 },
  occupierType: TileOccupier.RealmRegularLevel1,
};

it("stands the minimap once the map holds something to draw on it, never as an empty card", () => {
  act(() => root.render(<FrameMinimap key="empty" />));
  expect(framePlaces.partIn("minimap")).toBeNull();

  world.structures = [REALM];
  act(() => root.render(<FrameMinimap key="founded" />));
  expect(framePlaces.partIn("minimap")).not.toBeNull();
});
