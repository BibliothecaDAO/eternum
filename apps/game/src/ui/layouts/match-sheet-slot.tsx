import { type ReactNode, useLayoutEffect, useReducer } from "react";

import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";
import { useGameView } from "@/hooks/use-game-view";
import { DESKTOP_RAIL, framePlaces, matchWindow } from "@/three/game-ui/frame-places";
import { stack } from "@/three/ui/ui-node";

export const useSheetSlot = () => {
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(
    () =>
      framePlaces.follow((name) => {
        if (!name || name === "sheet") redraw();
      }),
    [],
  );
  return () => framePlaces.partIn("sheet");
};

export const MatchSheetSlot = ({ children }: { children?: ReactNode }) => {
  const phone = useHudLayout() === "phone";
  const keyboard = useKeyboardHeight();
  const sheet = useSheetSlot();
  useGameView("frame", useGameModeConfig().id, (look, page) => {
    const {
      width,
      height,
      page: over,
    } = matchWindow({ ...page, footInset: Math.max(page.footInset, keyboard) }, look.phone);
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
    <div hidden={occupied && phone} className={occupied ? "[&_[data-hud-rail]]:hidden" : undefined}>
      {children}
    </div>
  );
};
