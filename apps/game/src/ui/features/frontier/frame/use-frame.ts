import { useEffect, useMemo, useRef } from "react";

import { useHudLayout, useHudSideways, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { framePlaces } from "@/three/game-ui/frame-places";
import { openGameView } from "@/three/game-ui/game-layers";
import { subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import { type HudLook, hudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import type { HudMode } from "@/tokens";
import type { FigureRoll } from "@/three/ui/figure-roll";

import { followFrameRoom } from "./frame-room";
import { frameScreen, type FrameView, type SafeArea } from "./frame-screen";

const LEAST_MARGIN = 8;

type FrameForm = FrameView["form"];

export const useFrameForm = (): FrameForm => {
  const layout = useHudLayout();
  const sideways = useHudSideways();
  const tablet = useHudTablet();
  if (layout === "desktop") return "desktop";
  return sideways ? "sideways" : tablet ? "tablet" : "phone";
};

export const useFrameLook = (mode: HudMode, form: FrameForm): HudLook => hudLook(mode, form !== "desktop");

const safeAreaOf = (surface: HTMLElement): SafeArea => {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);";
  surface.append(probe);
  const style = getComputedStyle(probe);
  const inset = (value: string) => Math.max(LEAST_MARGIN, parseFloat(value) || 0);
  const safe = {
    top: inset(style.paddingTop),
    right: inset(style.paddingRight),
    bottom: inset(style.paddingBottom),
    left: inset(style.paddingLeft),
  };
  probe.remove();
  return safe;
};

type OpenedFrame = ReturnType<typeof openGameView> & { room: ReturnType<typeof followFrameRoom> };
type FrameContent = Omit<FrameView, "safe" | "keyboard" | "partIn">;
type FrameDrawing = (roll: FigureRoll) => FrameContent;

export const useFrame = (look: HudLook, draw: FrameDrawing, roll: FigureRoll): void => {
  const opened = useRef<OpenedFrame | null>(null);
  const style = useMemo(() => kitOf(look).viewStyle, [look]);
  const keyboard = useKeyboardHeight();

  useEffect(() => {
    const frame = openGameView("frame", style);
    const room = followFrameRoom(frame.surface);
    opened.current = { ...frame, room };
    return () => {
      room.stop();
      frame.close();
      opened.current = null;
    };
  }, [style]);

  useEffect(() => {
    const { view, surface, room } = opened.current!;
    const safe = safeAreaOf(surface);
    const partIn: FrameView["partIn"] = (name) => framePlaces.partIn(name);
    const show = () => {
      view.show((width, height) => frameScreen(look, { ...draw(roll), keyboard, safe, partIn }, width, height));
      room.frameShown();
    };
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
  }, [style, look, draw, keyboard, roll]);
};
