import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { HUD_QUERIES } from "@/tokens";
import {
  forwardLayers,
  type GameLayers,
  gameLayers,
  launcherLayers,
  openGameView,
  openGameWindow,
} from "@/three/game-ui/game-layers";
import type { PlaceScreen } from "@/three/launcher/place";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { overPage } from "@/three/ui/ui-window";

const PLACE_STYLE = { ...VIEW_STYLE, isStill: wantsLessMotion };

type PlaceDrawing = (screen: PlaceScreen) => UiBox;
type PageDrawing = (page: Required<PlaceScreen>) => UiBox;

type OpenView = (layers: GameLayers) => ReturnType<typeof openGameView>;

const OPENS = {
  frame: (layers) => openGameView("frame", PLACE_STYLE, layers),
  panel: (layers) => openGameView("panel", PLACE_STYLE, layers),
  window: (layers) => openGameWindow(PLACE_STYLE, layers),
} as const satisfies Record<string, OpenView>;

const useDrawnOver = (open: OpenView, layers: GameLayers, draw: PageDrawing): void => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  useEffect(() => {
    const view = open(layers);
    opened.current = view;
    return () => {
      view.close();
      opened.current = null;
    };
  }, [open, layers]);
  useEffect(() => {
    opened.current!.view.show((width, height, footInset, headInset) =>
      draw({ width, height, phone: !window.matchMedia(HUD_QUERIES.desktop).matches, headInset, footInset }),
    );
  }, [layers, draw]);
};

const clearPartOf = (page: Required<PlaceScreen>): PlaceScreen => ({
  ...page,
  height: page.height - page.headInset - page.footInset,
});

const useDrawnClearOfEdges = (layer: "frame" | "panel", draw: PlaceDrawing): void =>
  useDrawnOver(
    OPENS[layer],
    launcherLayers,
    useCallback(
      (page) =>
        column([draw(clearPartOf(page))], {
          width: page.width,
          height: page.height,
          pad: [page.headInset, 0, page.footInset, 0],
        }),
      [draw],
    ),
  );

export const usePlaceView = (draw: PlaceDrawing): void => useDrawnClearOfEdges("frame", draw);

export const usePlaceNotice = (draw: PlaceDrawing): void => useDrawnClearOfEdges("panel", draw);

export const useIsMatchInFront = (): boolean =>
  useSyncExternalStore(forwardLayers.follow, () => forwardLayers.read() === gameLayers);

export const usePlaceWindow = (dialog: PlaceDrawing, close?: () => void): void => {
  const layers = useSyncExternalStore(forwardLayers.follow, forwardLayers.read);
  const keyboard = useKeyboardHeight();
  const drawn = useCallback<PageDrawing>(
    (page) => {
      const aboveKeyboard = {
        ...page,
        height: page.height - keyboard,
        footInset: Math.max(0, page.footInset - keyboard),
      };
      return column([overPage(aboveKeyboard, dialog(clearPartOf(aboveKeyboard)), close)]);
    },
    [dialog, close, keyboard],
  );
  useDrawnOver(OPENS.window, layers, drawn);
};
