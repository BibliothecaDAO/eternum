import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { useFactView } from "@/hooks/use-fact-view";
import { type FramePart, framePlaces } from "@/three/game-ui/frame-places";
import { gameLayers } from "@/three/game-ui/game-layers";
import { readCameraView, subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import { WORLDMAP_CAMERA_ZOOM } from "@/three/scenes/worldmap-camera-view-profile";
import { useMinimapReading } from "@/ui/features/world/components/bottom-right-panel";
import { minimapMarkersView } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import {
  boxOf,
  type Framing,
  framingFor,
  type MinimapTile,
  moveCameraTo,
  resolveTileMarker,
  scaleAt,
  tilesInWindow,
  tilesMiddle,
  viewOrigin,
  windowAround,
  windowHolds,
  zoomCameraBy,
} from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

import { minimapCard, minimapInside, minimapOpener } from "./minimap";

const CARD_WIDTH = 304;
const INSIDE = minimapInside(CARD_WIDTH);
const VIEWPORT = { width: INSIDE, height: INSIDE };

const inHudPixels = (framing: Framing): Framing => ({ ...framing, scale: framing.scale / gameLayers.scale });

const useStand = (build: FramePart["build"], stands = true) => {
  useEffect(() => {
    if (stands) return framePlaces.stand("minimap", { build });
  }, [build, stands]);
};

export const FrameMinimap = () =>
  useWorldAppearanceStore((state) => state.minimap) ? <ShownMinimap /> : <HiddenMinimap />;

const HiddenMinimap = () => {
  const setMinimap = useWorldAppearanceStore((state) => state.setMinimap);
  useStand(useCallback(({ look }) => minimapOpener(look, () => setMinimap(true)), [setMinimap]));
  return null;
};

const useMinimapWindow = (tiles: readonly MinimapTile[]) => {
  const [origin, setOrigin] = useState(() => viewOrigin(readCameraView()));
  const beforeCamera = useMemo(
    (): Framing => ({
      ...tilesMiddle(tiles, origin),
      scale: scaleAt(WORLDMAP_CAMERA_ZOOM.defaultDistance, "badges"),
    }),
    [tiles, origin],
  );
  const framing = useCallback((): Framing => {
    const view = readCameraView();
    return inHudPixels(view ? framingFor(view, "badges") : beforeCamera);
  }, [beforeCamera]);
  const [shown, setShown] = useState(() => windowAround(boxOf(framing(), VIEWPORT)));
  useEffect(() => {
    const follow = () => {
      const next = viewOrigin(readCameraView());
      const box = boxOf(framing(), VIEWPORT);
      setOrigin((current) => (current.col === next.col && current.row === next.row ? current : next));
      setShown((current) => (windowHolds(current, box) ? current : windowAround(box)));
    };
    follow();
    return subscribeCameraView(follow);
  }, [framing]);
  const drawn = useMemo(() => tilesInWindow(tiles, origin, shown), [tiles, origin, shown]);
  return { drawn, framing };
};

const ShownMinimap = () => {
  const { tiles } = useMinimapReading();
  const { drawn, framing } = useMinimapWindow(tiles);
  const markers = useFactView(minimapMarkersView);
  const mode = useGameModeConfig().id;
  const setMinimap = useWorldAppearanceStore((state) => state.setMinimap);
  const latest = useRef(framing);
  useEffect(() => {
    latest.current = framing;
  }, [framing]);
  useStand(
    useCallback(
      ({ look }) =>
        minimapCard(
          look,
          {
            tiles: drawn,
            markerOf: (tile) => resolveTileMarker(tile, markers, mode),
            move: (inside) => {
              const { x, y, scale } = framing();
              return { x: inside / 2 - x * scale, y: inside / 2 - y * scale, scale };
            },
            drag: () => {
              const { x, y, scale } = latest.current();
              return (across, down) => moveCameraTo(x - across / scale, y - down / scale);
            },
            wheel: zoomCameraBy,
            hide: () => setMinimap(false),
          },
          CARD_WIDTH,
        ),
      [drawn, framing, markers, mode, setMinimap],
    ),
    tiles.length > 0,
  );
  return null;
};
