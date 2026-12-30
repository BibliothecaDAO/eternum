import { useShortcutStore } from "@/hooks/store/use-shortcut-store";
import {
  type StructureAction,
  useStructureActions,
} from "@/ui/features/world/containers/left-facets/use-structure-actions";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";
import { useEffect, useRef } from "react";
import { type IdleArmies, selectNextIdleArmy } from "./idle-armies";
import { words } from "@/ui/design-system/kit/words";

export const ORDER_KEYS: Partial<Record<StructureAction["id"], string>> = {
  build: "B",
  military: "M",
};

const PREFIX = "hud.";

export const useHudKeys = ({ idleArmies }: { idleArmies: IdleArmies }) => {
  const actions = useStructureActions();
  const latest = useRef({ actions, idleArmies });
  latest.current = { actions, idleArmies };

  useEffect(() => {
    // The world map's scene starts the manager too; the HUD's keys do not wait for it.
    getShortcutManager();
    const { addShortcut, removeShortcutsByPrefix } = useShortcutStore.getState();
    const openable = (id: string) =>
      latest.current.actions?.find((action) => action.id === id && action.refusal === null) ?? null;
    for (const [id, key] of Object.entries(ORDER_KEYS)) {
      addShortcut({
        id: `${PREFIX}${id}`,
        key: key.toLowerCase(),
        description: words.hud.openOrder(id === "build" ? words.build : words.military),
        condition: () => openable(id) !== null,
        action: () => openable(id)?.onClick(),
      });
    }
    addShortcut({
      id: `${PREFIX}idle-army`,
      key: "i",
      description: words.hud.nextIdleArmy,
      condition: () => latest.current.idleArmies.refusal === null,
      action: () => selectNextIdleArmy(latest.current.idleArmies.ids),
    });
    return () => removeShortcutsByPrefix(PREFIX);
  }, []);
};
