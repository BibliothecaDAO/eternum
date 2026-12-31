import { markHudCovered, tellHudRoomChanged } from "@/three/utils/labels/hud-clearance";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { useLayoutEffect, useMemo, useRef } from "react";

import { useHudLayout, useHudSideways, useHudTablet } from "@/hooks/helpers/use-compact-hud";
import { useMatchLook } from "@/hooks/helpers/use-match-look";
import { useNoticeBandStore } from "@/hooks/store/use-notice-band-store";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { column, type UiBox } from "@/three/ui/ui-node";
import { sizeWithin } from "@/three/ui/ui-layout";
import { framePlaces, type FramePlaceName } from "@/three/game-ui/frame-places";
import { openGameView } from "@/three/game-ui/game-layers";
import { subscribeCameraView } from "@/three/scenes/worldmap-camera-view";
import type { HudLook } from "@/three/ui/hud-look";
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

export const useFrameLook = (mode: HudMode, form: FrameForm): HudLook =>
  useMatchLook(mode, form === "phone" || form === "sideways");

type OpenedFrame = ReturnType<typeof openGameView> & {
  room: ReturnType<typeof followFrameRoom>;
  safeAreaAt: ReturnType<typeof readSafeArea>;
};
type FrameContent = Omit<FrameView, "safe" | "keyboard" | "noticeFoot" | "partIn">;
type FrameDrawing = (roll: FigureRoll) => FrameContent;

export const useFrame = (
  look: HudLook,
  draw: FrameDrawing,
  roll: FigureRoll,
  sheetOpen: boolean,
  tipTurned?: (isOpen: boolean) => void,
): void => {
  const opened = useRef<OpenedFrame | null>(null);
  const style = useMemo(() => ({ ...kitOf(look).viewStyle, isStill: wantsLessMotion, tipTurned }), [look, tipTurned]);
  const keyboard = useKeyboardHeight();
  const noticeFoot = useNoticeBandStore((state) => state.foot);

  useLayoutEffect(tellHudRoomChanged, [noticeFoot]);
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
    const { view, room, surface, safeAreaAt } = opened.current!;
    markHudCovered(surface, sheetOpen);
    const parts = liveParts(view);
    let screen: UiBox | undefined;
    const render = (width: number, height: number) => {
      parts.clear();
      const safe = safeAreaAt(width, height);
      const content = draw(roll);
      screen = frameScreen(look, { ...content, keyboard, noticeFoot, safe, partIn: parts.partIn }, width, height);
      return screen;
    };
    const show = () => {
      screen = undefined;
      view.showWhenDrawn(render, room.frameShown);
    };
    show();
    const stopRolling = roll.follow(show);
    const stopPlaces = framePlaces.follow((name) => {
      if (!name) return show();
      if (name === "minimap") return parts.refreshMap();
      if (!screen || !parts.refresh(name)) return show();
      view.showWhenDrawn(
        (width, height) => (screen?.width === width && screen.height === height ? screen : render(width, height)),
        room.frameShown,
      );
    });
    const stopCamera = subscribeCameraView(parts.refreshMap);
    return () => {
      stopRolling();
      stopPlaces();
      stopCamera();
    };
  }, [style, look, draw, keyboard, noticeFoot, roll, sheetOpen]);
};

const liveParts = (view: OpenedFrame["view"]) => {
  const updates = new Map<FramePlaceName, () => boolean>();
  let refreshMap: (() => void) | undefined;
  const partIn: FrameView["partIn"] = (name) => {
    const part = framePlaces.partIn(name);
    if (!part) return null;
    if (name === "minimap")
      return {
        build(space) {
          const card = part.build(space);
          refreshMap = () => {
            if (framePlaces.partIn(name) !== part) return;
            Object.assign(card, part.build(space));
            view.refreshFixed(card);
          };
          return card;
        },
      };
    if (name !== "chat" && name !== "lesson") return part;
    const { tracker } = part;
    const unchanged = () => part.tracker?.objective === tracker?.objective && part.tracker?.open === tracker?.open;
    if (tracker) updates.set(name, unchanged);
    return {
      tracker: tracker && { ...tracker, toggle: () => part.tracker?.toggle() },
      build(space) {
        const box = column([part.build(space)]);
        const size = sizeWithin(box, space.width);
        updates.set(name, () => {
          if (!unchanged()) return false;
          box.children = [part.build(space)];
          const next = sizeWithin(box, space.width);
          return next.width === size.width && next.height === size.height;
        });
        return box;
      },
    };
  };
  return {
    partIn,
    refresh: (name: FramePlaceName) => updates.get(name)?.(),
    refreshMap: () => refreshMap?.(),
    clear() {
      updates.clear();
      refreshMap = undefined;
    },
  };
};
