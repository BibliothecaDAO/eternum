import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { HUD_QUERIES } from "@/tokens";
import { forwardLayers, type GameLayers, gameLayers, launcherLayers, openGameView } from "@/three/game-ui/game-layers";
import type { PlaceScreen } from "@/three/launcher/place";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";

type PlaceDrawing = (screen: PlaceScreen) => UiBox;

const useDrawnOver = (layer: "frame" | "panel" | "popup", layers: GameLayers, draw: PlaceDrawing): void => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  useEffect(() => {
    const view = openGameView(layer, VIEW_STYLE, layers);
    opened.current = view;
    return () => {
      view.close();
      opened.current = null;
    };
  }, [layer, layers]);
  useEffect(() => {
    opened.current!.view.show((width, height) =>
      draw({ width, height, phone: !window.matchMedia(HUD_QUERIES.desktop).matches }),
    );
  }, [layers, draw]);
};

export const usePlaceView = (draw: PlaceDrawing): void => useDrawnOver("frame", launcherLayers, draw);

export const usePlaceNotice = (draw: PlaceDrawing): void => useDrawnOver("panel", launcherLayers, draw);

export const useIsMatchInFront = (): boolean =>
  useSyncExternalStore(forwardLayers.follow, () => forwardLayers.read() === gameLayers);

export const usePlaceWindow = (dialog: PlaceDrawing, close?: () => void): void => {
  const layers = useSyncExternalStore(forwardLayers.follow, forwardLayers.read);
  const keyboard = useKeyboardHeight();
  const drawn = useCallback<PlaceDrawing>(
    (screen) => {
      const aboveKeyboard = { ...screen, height: screen.height - keyboard };
      return column([overPage(aboveKeyboard, dialog(aboveKeyboard), close)]);
    },
    [dialog, close, keyboard],
  );
  useDrawnOver("popup", layers, drawn);
};
