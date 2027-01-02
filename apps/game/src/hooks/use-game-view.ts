import { useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { openGameView } from "@/three/game-ui/game-layers";
import type { FigureRoll } from "@/three/ui/figure-roll";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiScreen, UiViewStyle } from "@/three/ui/ui-view";
import type { HudMode } from "@/tokens";

import { wantsLessMotion } from "./store/use-world-appearance-store";
import { useHudLayout } from "./helpers/use-compact-hud";
import { useMatchLook } from "./helpers/use-match-look";

type GameLayerName = Parameters<typeof openGameView>[0];

interface GamePage {
  width: number;
  height: number;
  headInset: number;
  footInset: number;
}

type GameScreen = (look: HudLook, page: GamePage) => ReturnType<UiScreen>;

/** A layer's view, open until its owner goes: a new style is worn by the view as it stands, so what is typed in it stays. */
export const useOpenGameView = (layer: GameLayerName, style: UiViewStyle) => {
  const opened = useRef<ReturnType<typeof openGameView> | null>(null);
  useLayoutEffect(() => {
    if (opened.current) opened.current.restyle(style);
    else opened.current = openGameView(layer, style);
  }, [layer, style]);
  useLayoutEffect(() => {
    return () => {
      opened.current?.close();
      opened.current = null;
    };
  }, [layer]);
  return opened;
};

export const useGameView = (layer: GameLayerName, mode: HudMode, screen: GameScreen, roll?: FigureRoll): void => {
  const look = useMatchLook(mode, useHudLayout() === "phone");
  const style = useMemo(() => ({ ...kitOf(look).viewStyle, isStill: wantsLessMotion }), [look]);
  const opened = useOpenGameView(layer, style);
  useEffect(() => {
    return roll?.follow(() => opened.current?.view.invalidate());
  }, [roll, opened]);
  useLayoutEffect(() => {
    opened.current!.view.show((width, height, footInset, headInset) =>
      screen(look, { width, height, headInset, footInset }),
    );
  });
};
