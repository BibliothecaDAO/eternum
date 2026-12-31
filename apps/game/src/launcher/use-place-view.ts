import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from "react";

import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useKeyboardHeightOn } from "@/hooks/use-keyboard-inset";
import { HUD_QUERIES } from "@/tokens";
import {
  forwardLayers,
  type GameLayers,
  gameLayers,
  launcherLayers,
  openGameView,
  openGameWindow,
} from "@/three/game-ui/game-layers";
import { matchWindow } from "@/three/game-ui/frame-places";
import type { PlaceScreen } from "@/three/launcher/place";
import { appViewStyle, PHONE_BAR_HEIGHT } from "@/three/ui/ui-kit";
import { column, type UiBox } from "@/three/ui/ui-node";
import { hungUnder, overPage } from "@/three/ui/ui-window";

import { placeMeasures, roomOnBar, underHead } from "./place-frame";
import { useCountsAsOpen } from "./windows/open-windows";
import { WindowSeat } from "./windows/window-seat";
import { DOCKED_CHAT } from "./windows/chat-size";

const placeStyle = () => ({ ...appViewStyle(), isStill: wantsLessMotion });

type PlaceDrawing = (screen: PlaceScreen) => UiBox;
type PageDrawing = (page: Required<PlaceScreen>) => UiBox;

type OpenView = (layers: GameLayers) => ReturnType<typeof openGameView>;

const OPENS = {
  frame: (layers) => openGameView("frame", placeStyle(), layers),
  panel: (layers) => openGameView("panel", placeStyle(), layers),
  window: (layers) => openGameWindow(placeStyle(), layers),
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

export type Hang = (phone: boolean) => { top: number; side: number };

export interface WindowStand {
  hang?: Hang;
  onPhoneBar?: boolean;
}

export const PhoneWindowHead = createContext<((inset: number) => number) | null>(null);

const PHONE_BAR_ROOM = PHONE_BAR_HEIGHT + placeMeasures(true).foot;

export const usePlaceWindow = (
  dialog: PlaceDrawing,
  close?: () => void,
  { hang, onPhoneBar = false }: WindowStand = {},
): void => {
  const layers = useSyncExternalStore(forwardLayers.follow, forwardLayers.read);
  useCountsAsOpen(useContext(WindowSeat) !== null);
  const belowHead = useContext(PhoneWindowHead);
  const keyboard = useKeyboardHeightOn(layers);
  const drawn = useCallback<PageDrawing>(
    (page) => {
      const isOverBar = page.phone && onPhoneBar && keyboard === 0;
      const headInset =
        page.phone && keyboard === 0 && belowHead
          ? belowHead(page.headInset)
          : page.headInset + (isOverBar ? underHead(true).top : 0);
      const aboveKeyboard = {
        ...page,
        height: page.height - keyboard,
        headInset,
        footInset: Math.max(0, page.footInset - keyboard) + (isOverBar ? PHONE_BAR_ROOM : 0),
      };
      const screen = clearPartOf(aboveKeyboard);
      if (hang) return column([hungUnder(aboveKeyboard, dialog(screen), hang(page.phone), close)]);
      if (page.phone) return column([overPage(aboveKeyboard, dialog(screen), close, !onPhoneBar)]);
      if (layers === launcherLayers) {
        const { top, foot } = roomOnBar(screen);
        return column([hungUnder(aboveKeyboard, dialog({ ...screen, height: foot - top }), underHead(false), close)]);
      }
      const {
        page: rail,
        width,
        height,
      } = keyboard > 0
        ? matchWindow(aboveKeyboard, page.phone, 0)
        : matchWindow({ ...aboveKeyboard, footInset: aboveKeyboard.footInset + DOCKED_CHAT.strip }, page.phone);
      return column([overPage(rail, dialog({ ...screen, width, height }), close)]);
    },
    [dialog, close, keyboard, hang, onPhoneBar, layers, belowHead],
  );
  useDrawnOver(OPENS.window, layers, drawn);
};
