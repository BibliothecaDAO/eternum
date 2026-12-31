import { useCallback, useEffect, useMemo, useState } from "react";

import { DEEP_DEPTH, expeditionCenter, expeditionDepth, type ExpeditionRules } from "@bibliothecadao/eternum";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { hexKey } from "@/three/utils/hex-lattice";
import type { MapLayer as GroundLayer } from "@bibliothecadao/types";
import type { MapLayer } from "../hud/map-layers";
import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useFactView } from "@/hooks/use-fact-view";
import { useFramePart } from "@/hooks/use-frame-part";
import type { FramePart } from "@/three/game-ui/frame-places";
import { matchScaleFor } from "@/three/game-ui/hud-scale";
import { readCameraView } from "@/three/scenes/worldmap-camera-view";
import { useMinimapTiles } from "@/ui/features/world/components/bottom-right-panel";
import { minimapMarkersView } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import {
  groundToPixel,
  type MinimapTile,
  moveCameraTo,
  resolveTileMarker,
  zoomCameraBy,
} from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

import { deepBoardView } from "@/three/terrain/deep-lands";
import { minimapCard } from "./minimap";
import { type MinimapLayout, minimapLayout } from "./minimap-layout";

const windowScale = () => matchScaleFor(window.innerWidth, window.innerHeight);

const useWindowScale = (): number => {
  const [scale, setScale] = useState(windowScale);
  useEffect(() => {
    const fit = () => setScale(windowScale());
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return scale;
};

const useLayout = (tiles: readonly MinimapTile[], layer: GroundLayer, rules: Board["rules"]): (() => MinimapLayout) => {
  const markers = useFactView(minimapMarkersView);
  const deep = useFactView(deepBoardView);
  const mode = useGameModeConfig().id;
  const scale = useWindowScale();
  return useCallback(
    () =>
      minimapLayout({
        rules,
        deep,
        tiles,
        markerOf: (tile) => resolveTileMarker(tile, markers, mode),
        layer,
        scale,
      }),
    [rules, deep, tiles, markers, mode, layer, scale],
  );
};

interface Board {
  layer: MapLayer;
  rules: Pick<ExpeditionRules, "spacing">;
}

export const FrameMinimap = ({ layer, rules }: Board) => {
  const { tiles: all } = useMinimapTiles();
  const board = useUIStore(
    ({ cameraTargetHex }) => cameraTargetHex && hexKey(expeditionCenter(rules, cameraTargetHex)),
  );
  const depth = layer === "deep" ? DEEP_DEPTH : layer;
  const tiles = useMemo(
    () =>
      all.filter(
        (tile) =>
          expeditionDepth(rules, { y: tile.row }) === depth &&
          (!board || hexKey(expeditionCenter(rules, tile)) === board),
      ),
    [all, board, depth, rules],
  );
  const layoutAtCamera = useLayout(tiles, depth, rules);
  const build = useCallback<FramePart["build"]>(
    ({ look }) => {
      const layout = layoutAtCamera();
      return minimapCard(look, {
        layout,
        press: ({ target }) => moveCameraTo(target.x, target.y),
        drag: () => {
          const { x, y } = groundToPixel(readCameraView()?.target ?? { x: 0, z: 0 });
          return (across, down) => moveCameraTo(x - across / layout.zoom, y - down / layout.zoom);
        },
        wheel: zoomCameraBy,
      });
    },
    [layoutAtCamera],
  );
  const part = useMemo(() => (tiles.length ? { build } : null), [tiles, build]);
  useFramePart("minimap", part);
  return null;
};
