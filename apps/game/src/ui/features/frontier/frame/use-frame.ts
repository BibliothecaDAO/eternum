import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useLayoutEffect, useMemo, useRef } from "react";

import { useHudLayout, useHudSideways, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { framePlaces } from "@/three/game-ui/frame-places";
import { HudStage, type HudStageView } from "@/three/game-ui/hud-stage";
import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { HudMode } from "@/tokens";
import type { FigureRoll } from "@/three/ui/figure-roll";

import { followFrameRoom } from "./frame-room";
import { frameScreen, type FrameView } from "./frame-screen";
import { readSafeArea } from "./safe-area";

type FrameForm = FrameView["form"];

export const useFrameForm = (): FrameForm => {
  const layout = useHudLayout();
  const sideways = useHudSideways();
  const tablet = useHudTablet();
  if (layout === "desktop") return "desktop";
  return sideways ? "sideways" : tablet ? "tablet" : "phone";
};

export const useFrameLook = (mode: HudMode, form: FrameForm): HudLook => hudLook(mode, form !== "desktop");

type OpenedFrame = ReturnType<typeof openGameView> & {
  room: ReturnType<typeof followFrameRoom>;
  safeAreaAt: ReturnType<typeof readSafeArea>;
};
type FrameContent = Omit<FrameView, "safe" | "keyboard" | "noticeFoot" | "partIn">;
type FrameDrawing = (roll: FigureRoll) => FrameContent & { stage?: HudStageView };

function closeStage() {
  const current = gameLayers.hud;
  gameLayers.hud = null;
  void current?.dispose();
}

function showStage(stage: HudStageView | undefined, width: number, height: number) {
  if (!stage) return closeStage();
  const current = (gameLayers.hud ??= new HudStage());
  void current.prepare(stage, width, height).catch((error) => console.error("HUD figure preparation failed", error));
}

export const useFrame = (
  look: HudLook,
  draw: FrameDrawing,
  roll: FigureRoll,
  tipTurned?: (isOpen: boolean) => void,
): void => {
  const opened = useRef<OpenedFrame | null>(null);
  const style = useMemo(() => ({ ...kitOf(look).viewStyle, isStill: wantsLessMotion, tipTurned }), [look, tipTurned]);
  const keyboard = useKeyboardHeight();
  const noticeFoot = useNoticeBandStore((state) => state.foot);

  useLayoutEffect(() => {
    const frame = openGameView("frame", style);
    const room = followFrameRoom(frame.surface);
    opened.current = { ...frame, room, safeAreaAt: readSafeArea(frame.surface) };
    return () => {
      closeStage();
      room.stop();
      frame.close();
      opened.current = null;
    };
  }, [style]);

  useLayoutEffect(() => {
    const { view, room, safeAreaAt } = opened.current!;
    const partIn: FrameView["partIn"] = (name) => framePlaces.partIn(name);
    const show = () =>
      view.showWhenDrawn((width, height) => {
        const safe = safeAreaAt(width, height);
        const { stage, ...content } = draw(roll);
        showStage(content.form === "desktop" ? stage : undefined, width, height);
        return frameScreen(look, { ...content, keyboard, noticeFoot, safe, partIn }, width, height);
      }, room.frameShown);
    show();
    const stopRolling = roll.follow(show);
    const stopPlaces = framePlaces.follow(show);
    const stopCamera = subscribeCameraView(() => {
      if (framePlaces.partIn("minimap")) view.invalidate();
    });
    return () => {
      stopRolling();
      stopPlaces();
      stopCamera();
    };
  }, [style, look, draw, keyboard, noticeFoot, roll]);
};
