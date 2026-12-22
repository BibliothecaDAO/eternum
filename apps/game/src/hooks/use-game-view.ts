import { useLayoutEffect, useRef } from "react";

import { openGameView } from "@/three/game-ui/game-layers";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiScreen } from "@/three/ui/ui-view";
import type { HudMode } from "@/tokens";

import { useHudLayout } from "./helpers/use-compact-hud";

type GameLayerName = Parameters<typeof openGameView>[0];

type GameScreen = (look: HudLook, page: { width: number; height: number }) => ReturnType<UiScreen>;

export const useGameView = (layer: GameLayerName, mode: HudMode, screen: GameScreen): void => {
  const look = hudLook(mode, useHudLayout() === "phone");
  const open = useRef<ReturnType<typeof openGameView> | null>(null);
  useLayoutEffect(() => {
    const opened = openGameView(layer, kitOf(look).viewStyle);
    open.current = opened;
    return () => {
      open.current = null;
      opened.close();
    };
  }, [layer, look]);
  useLayoutEffect(() => {
    open.current!.view.show((width, height) => screen(look, { width, height }));
  });
};
