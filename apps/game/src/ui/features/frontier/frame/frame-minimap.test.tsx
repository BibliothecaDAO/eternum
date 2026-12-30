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
import { useFramePart } from "@/hooks/use-frame-part";
import { hudLook } from "@/three/ui/hud-look";
import { column } from "@/three/ui/ui-node";
import { forgetCameraView, publishCameraView } from "@/three/scenes/worldmap-camera-view";
import { framePlaces } from "@/three/game-ui/frame-places";

import { FrameMinimap } from "./frame-minimap";

const root = createRoot(document.createElement("div"));
afterEach(() => {
  act(() => root.render(null));
  forgetCameraView();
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
  const part = framePlaces.partIn("minimap");
  const stand = vi.spyOn(framePlaces, "stand");
  act(() => publishCameraView({ x: 1, z: 2 }, 12));
  act(() => publishCameraView({ x: 3, z: 4 }, 16));
  expect(framePlaces.partIn("minimap")).toBe(part);
  expect(stand).not.toHaveBeenCalled();
  stand.mockRestore();
  read.dispose();
});

it("keeps an inline part in place while drawing its latest content", () => {
  const Chat = ({ width }: { width: number }) => {
    useFramePart("chat", { build: () => column([], { width }) });
    return null;
  };
  act(() => root.render(<Chat width={100} />));
  const chat = framePlaces.partIn("chat")!;
  const stand = vi.spyOn(framePlaces, "stand");
  act(() => root.render(<Chat width={200} />));
  expect(framePlaces.partIn("chat")).toBe(chat);
  expect(stand).not.toHaveBeenCalled();
  expect(chat.build({ look: hudLook("frontier", false), width: 300, height: 500 }).width).toBe(200);
  stand.mockRestore();
});
