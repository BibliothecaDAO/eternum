import { useShortcutStore } from "@/hooks/store/use-shortcut-store";
import { words } from "@/ui/design-system/kit/words";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";
import { useEffect, useRef } from "react";

const TURN_SHORTCUT = "build.turn";

export const useTurnKey = (turn: (() => void) | undefined) => {
  const latest = useRef(turn);
  latest.current = turn;
  useEffect(() => {
    getShortcutManager();
    const { addShortcut, removeShortcut } = useShortcutStore.getState();
    addShortcut({
      id: TURN_SHORTCUT,
      key: "r",
      description: words.turnBuilding,
      condition: () => latest.current !== undefined,
      action: () => latest.current?.(),
    });
    return () => removeShortcut(TURN_SHORTCUT);
  }, []);
};
