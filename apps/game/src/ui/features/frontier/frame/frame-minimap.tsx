import { useCallback, useEffect, useState } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useFactView } from "@/hooks/use-fact-view";
import { type FramePart, framePlaces } from "@/three/game-ui/frame-places";
import { hudScaleFor } from "@/three/game-ui/hud-scale";
import { HUD_SEATS as STAGE } from "@/three/game-ui/hud-stage-view";
import { readCameraView, subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import { useMinimapReading } from "@/ui/features/world/components/bottom-right-panel";
import { minimapMarkersView } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import {
  groundToPixel,
  type MinimapTile,
  moveCameraTo,
  resolveTileMarker,
  viewOrigin,
  zoomCameraBy,
} from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

import { COMPUTER_EDGE } from "./hud-seats";
import { minimapCard } from "./minimap";
import { type MinimapLayout, minimapLayout } from "./minimap-layout";

const { at, radius } = STAGE.hex;
const IN_THE_HEXAGON = [at[0] - radius - COMPUTER_EDGE, COMPUTER_EDGE + radius - at[1]] as const;

const cameraPlace = (followsCamera: boolean): string => {
  const view = readCameraView();
  const { col, row } = viewOrigin(view);
  const { x, z } = view?.target ?? { x: 0, z: 0 };
  return followsCamera ? `${col},${row},${Math.round(x)},${Math.round(z)}` : `${col},${row}`;
};

const windowScale = () => hudScaleFor(window.innerWidth, window.innerHeight);

const useWindowScale = (): number => {
  const [scale, setScale] = useState(windowScale);
  useEffect(() => {
    const fit = () => setScale(windowScale());
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
};

const useLayout = (tiles: readonly MinimapTile[], deep: boolean): MinimapLayout => {
  const markers = useFactView(minimapMarkersView);
  const mode = useGameModeConfig().id;
  const scale = useWindowScale();
  const read = useCallback(
    () => minimapLayout({ tiles, markerOf: (tile) => resolveTileMarker(tile, markers, mode), deep, scale }),
    [tiles, markers, mode, deep, scale],
  );
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    let drawnFrom: { followsCamera: boolean; place: string } | null = null;
    const follow = () => {
      if (drawnFrom?.place === cameraPlace(drawnFrom?.followsCamera ?? false)) return;
      const next = read();
      drawnFrom = { followsCamera: next.followsCamera, place: cameraPlace(next.followsCamera) };
      setLayout(next);
    };
    follow();
    return subscribeCameraView(follow);
  }, [read]);
  return layout;
};

export const FrameMinimap = ({ deep }: { deep: boolean }) => {
  const { tiles } = useMinimapReading();
  const layout = useLayout(tiles, deep);
  const build = useCallback<FramePart["build"]>(
    ({ look }) => ({
      ...minimapCard(look, {
        layout,
        press: ({ target }) => moveCameraTo(target.x, target.y),
        drag: () => {
          const { x, y } = groundToPixel(readCameraView()?.target ?? { x: 0, z: 0 });
          return (across, down) => moveCameraTo(x - across / layout.zoom, y - down / layout.zoom);
        },
        wheel: zoomCameraBy,
      }),
      offset: IN_THE_HEXAGON,
    }),
    [layout],
  );
  const stands = tiles.length > 0;
  useEffect(() => {
    if (stands) return framePlaces.stand("minimap", { build });
  }, [build, stands]);
  return null;
};
