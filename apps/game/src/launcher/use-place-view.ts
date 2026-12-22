import { useEffect, useRef } from "react";

import { HUD_QUERIES } from "@/tokens";
import { launcherLayers, openGameView } from "@/three/game-ui/game-layers";
import type { PlaceScreen } from "@/three/launcher/place";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";

type PlaceDrawing = (screen: PlaceScreen) => UiBox;
type PlaceLayer = "frame" | "popup";

const useDrawnOver = (layer: PlaceLayer, draw: PlaceDrawing): void => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  useEffect(() => {
    const view = openGameView(layer, VIEW_STYLE, launcherLayers);
    opened.current = view;
    return () => {
      view.close();
      opened.current = null;
    };
  }, [layer]);
  useEffect(() => {
    opened.current!.view.show((width, height) =>
      draw({ width, height, phone: !window.matchMedia(HUD_QUERIES.desktop).matches }),
    );
  }, [draw]);
};

export const usePlaceView = (draw: PlaceDrawing): void => useDrawnOver("frame", draw);

export const usePlaceWindow = (dialog: PlaceDrawing, close: () => void): void =>
  useDrawnOver("popup", (screen) => overPage(screen, dialog(screen), close));
