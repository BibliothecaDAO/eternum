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
import { appViewStyle } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { hungUnder, overPage } from "@/three/ui/ui-window";
import { wornSkin } from "@/three/ui/worn-skin";

const placeStyle = () => ({ ...appViewStyle(), isStill: wantsLessMotion });

type PlaceDrawing = (screen: PlaceScreen) => UiBox;
type PageDrawing = (page: Required<PlaceScreen>) => UiBox;

type OpenView = (layers: GameLayers) => ReturnType<typeof openGameView>;

const OPENS = {
  frame: (layers) => openGameView("frame", placeStyle(), layers),
  panel: (layers) => openGameView("panel", placeStyle(), layers),
  window: (layers) => openGameWindow(placeStyle(), layers),
} as const satisfies Record<string, OpenView>;

const inTheSkinOf = <Drawn>(layers: GameLayers, draw: () => Drawn): Drawn =>
  layers === launcherLayers ? wornSkin.drawIn("launcher", draw) : draw();

const useDrawnOver = (open: OpenView, layers: GameLayers, draw: PageDrawing): void => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  useEffect(() => {
    const view = inTheSkinOf(layers, () => open(layers));
    opened.current = view;
    return () => {
      view.close();
      opened.current = null;
    };
  }, [open, layers]);
  useEffect(() => {
    opened.current!.view.show((width, height, footInset, headInset) =>
      inTheSkinOf(layers, () =>
        draw({ width, height, phone: !window.matchMedia(HUD_QUERIES.desktop).matches, headInset, footInset }),
      ),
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

export type Hang = (phone: boolean) => { top: number; side: number };

export const usePlaceWindow = (dialog: PlaceDrawing, close?: () => void, hang?: Hang): void => {
  const layers = useSyncExternalStore(forwardLayers.follow, forwardLayers.read);
  const keyboard = useKeyboardHeight();
  const drawn = useCallback<PageDrawing>(
    (page) => {
      const aboveKeyboard = {
        ...page,
        height: page.height - keyboard,
        footInset: Math.max(0, page.footInset - keyboard),
      };
      const drawn = dialog(clearPartOf(aboveKeyboard));
      return column([
        hang ? hungUnder(aboveKeyboard, drawn, hang(page.phone), close) : overPage(aboveKeyboard, drawn, close),
      ]);
    },
    [dialog, close, keyboard, hang],
  );
  useDrawnOver(OPENS.window, layers, drawn);
};
