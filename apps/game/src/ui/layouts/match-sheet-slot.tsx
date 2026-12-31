import { type ReactNode, createContext, useContext, useLayoutEffect, useReducer } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { DOCKED_CHAT } from "@/launcher/windows/chat-size";
import { useKeyboardHeightOn } from "@/hooks/use-keyboard-inset";
import { useGameView } from "@/hooks/use-game-view";
import { DESKTOP_RAIL, framePlaces, matchWindow } from "@/three/game-ui/frame-places";
import { gameLayers } from "@/three/game-ui/game-layers";
import { stack } from "@/three/ui/ui-node";

export const useSheetSlot = () => {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => {
    return framePlaces.follow((name) => {
      if (!name || name === "sheet" || name === "chat") redraw();
    });
  }, []);
  return () => framePlaces.partIn("sheet");
};

const CoveredBySheet = createContext<"none" | "phone" | "rail">("none");
export const useCoveredBySheet = () => useContext(CoveredBySheet);

export const MatchSheetSlot = ({ children }: { children?: ReactNode }) => {
  const form = useHudNavForm();
  const keyboard = useKeyboardHeightOn(gameLayers);
  const sheet = useSheetSlot();
  useGameView("frame", useGameModeConfig().id, (look, page) => {
    const chatOpen = framePlaces.partIn("chat")?.size === "tall";
    const aboveChat = chatOpen ? DOCKED_CHAT.minimum - DOCKED_CHAT.strip : 0;
    const actions = form === "tablet" && children && !keyboard ? DESKTOP_RAIL.tools : 0;
    const footInset = Math.max(page.footInset + actions, keyboard) + aboveChat;
    const {
      width,
      height,
      page: over,
    } = matchWindow({ ...page, footInset }, look.phone, keyboard > 0 && !chatOpen ? 0 : DESKTOP_RAIL.tools);
    const { edge } = DESKTOP_RAIL;
    return stack([sheet()?.build({ width, height, look })], {
      ...page,
      pad: [over.headInset + edge, over.phone ? 8 : edge, over.footInset + edge, 0],
      align: over.phone ? "end" : "start",
      justify: "end",
    });
  });
  if (!children) return null;
  const covered = !sheet() ? "none" : form === "phone" ? "phone" : "rail";
  return <CoveredBySheet.Provider value={covered}>{children}</CoveredBySheet.Provider>;
};
