import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useLayoutEffect, useMemo, useRef } from "react";

import { useHudLayout, useHudSideways, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { framePlaces } from "@/three/game-ui/frame-places";
import { openGameView } from "@/three/game-ui/game-layers";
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
type FrameDrawing = (roll: FigureRoll) => FrameContent;

const showWaiting = (waiting: { current: (() => void) | null }): void => {
  const show = waiting.current;
  waiting.current = null;
  show?.();
};

export const useFrame = (
  look: HudLook,
  draw: FrameDrawing,
  roll: FigureRoll,
  tipTurned?: (isOpen: boolean) => void,
): void => {
  const opened = useRef<OpenedFrame | null>(null);
  const waiting = useRef<(() => void) | null>(null);
  const style = useMemo(() => ({ ...kitOf(look).viewStyle, isStill: wantsLessMotion, tipTurned }), [look, tipTurned]);
  const keyboard = useKeyboardHeight();
  const noticeFoot = useNoticeBandStore((state) => state.foot);

  useLayoutEffect(() => {
    const frame = openGameView("frame", style);
    const room = followFrameRoom(frame.surface);
    opened.current = { ...frame, room, safeAreaAt: readSafeArea(frame.surface) };
    return () => {
      room.stop();
      frame.close();
      opened.current = null;
    };
  }, [style]);

  useLayoutEffect(() => {
    const { view, room, safeAreaAt } = opened.current!;
    const partIn: FrameView["partIn"] = (name) => framePlaces.partIn(name);
    const showNow = () => {
      view.show((width, height) => {
        const safe = safeAreaAt(width, height);
        return frameScreen(look, { ...draw(roll), keyboard, noticeFoot, safe, partIn }, width, height);
      });
      room.frameShown();
    };
    const show = () => {
      if (!waiting.current) queueMicrotask(() => showWaiting(waiting));
      waiting.current = showNow;
    };
    show();
    const stopRolling = roll.follow(show);
    const stopPlaces = framePlaces.follow(show);
    const stopCamera = subscribeCameraView(() => {
      if (framePlaces.partIn("minimap")) view.invalidate();
    });
    return () => {
      waiting.current &&= () => {};
      stopRolling();
      stopPlaces();
      stopCamera();
    };
  }, [style, look, draw, keyboard, noticeFoot, roll]);
};
