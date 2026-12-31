import { type ReactNode, useLayoutEffect, useReducer } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { DOCKED_CHAT } from "@/launcher/windows/chat-size";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { useGameView } from "@/hooks/use-game-view";
import { DESKTOP_RAIL, framePlaces, matchWindow } from "@/three/game-ui/frame-places";
import { stack } from "@/three/ui/ui-node";

export const useSheetSlot = () => {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(
    () =>
      framePlaces.follow((name) => {
        if (!name || name === "sheet" || name === "chat") redraw();
      }),
    [],
  );
  return () => framePlaces.partIn("sheet");
};

export const MatchSheetSlot = ({ children }: { children?: ReactNode }) => {
  const form = useHudNavForm();
  const keyboard = useKeyboardHeight();
  const sheet = useSheetSlot();
  useGameView("frame", useGameModeConfig().id, (look, page) => {
    const chatOpen = framePlaces.partIn("chat")?.size === "tall";
    const aboveChat = chatOpen ? DOCKED_CHAT.minimum - DOCKED_CHAT.strip : 0;
    const actions = form === "tablet" && children && !keyboard ? DESKTOP_RAIL.tools : 0;
    const footInset = Math.max(page.footInset + aboveChat + actions, keyboard);
    const { width, height, page: over } = matchWindow({ ...page, footInset }, look.phone);
    const { edge } = DESKTOP_RAIL;
    return stack([sheet()?.build({ width, height, look })], {
      ...page,
      pad: [over.headInset + edge, over.phone ? 8 : edge, over.footInset + edge, 0],
      align: over.phone ? "end" : "start",
      justify: "end",
    });
  });
  if (!children) return null;
  const occupied = !!sheet();
  return (
    <div hidden={occupied && form === "phone"} className={occupied ? "[&_[data-hud-rail]]:hidden" : undefined}>
      {children}
    </div>
  );
};
