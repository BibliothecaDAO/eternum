import { useEffect, useLayoutEffect, useRef } from "react";

import { openGameView } from "@/three/game-ui/game-layers";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiScreen } from "@/three/ui/ui-view";
import type { HudMode } from "@/tokens";

import { useWorldAppearanceStore } from "./store/use-world-appearance-store";
import { useHudLayout } from "./helpers/use-compact-hud";

type GameLayerName = Parameters<typeof openGameView>[0];

interface GamePage {
  width: number;
  height: number;
  headInset: number;
  footInset: number;
}

type GameScreen = (look: HudLook, page: GamePage) => ReturnType<UiScreen>;

const wantsLessMotion = (): boolean => useWorldAppearanceStore.getState().reducedMotion;

export const useGameView = (layer: GameLayerName, mode: HudMode, screen: GameScreen, roll?: FigureRoll): void => {
  const look = hudLook(mode, useHudLayout() === "phone");
  const open = useRef<ReturnType<typeof openGameView> | null>(null);
  useLayoutEffect(() => {
    const opened = openGameView(layer, { ...kitOf(look).viewStyle, isStill: wantsLessMotion });
    open.current = opened;
    return () => {
      open.current = null;
      opened.close();
    };
  }, [layer, look]);
  useEffect(() => {
    return roll?.follow(() => open.current?.view.invalidate());
  }, [roll]);
  useLayoutEffect(() => {
    open.current!.view.show((width, height, footInset, headInset) =>
      screen(look, { width, height, headInset, footInset }),
    );
  });
};
