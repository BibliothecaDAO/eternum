import { useState } from "react";

import { playOnApplied } from "@/audio/sound-cues";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { HudLook } from "@/three/ui/hud-look";
import { column, row, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { canIssueOrders } from "@/utils/can-issue-orders";

import { configManager } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { useBaneCut } from "../day/bane-mark";
import { deleteAsk } from "../delete-ask";
import { useFrameForm } from "../frame/use-frame";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import type { DockArmy } from "../hud/dock-armies";
import { useArmyFillPress } from "../relics/use-army-fill-press";
import { useRelicDock } from "../relics/use-relic-dock";
import { heldItemButton } from "../shop/held-item-button";
import { useHeldItemOnArmy } from "../shop/use-held-item";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { useArmyRefill } from "./army-refill";
import type { ArmyPanelView } from "./army-screen";
import { useOathsView } from "./use-oaths-view";
import { useWayDownView, wayDownButton, wayDownLine } from "./army-way-down";

const useOwnUnit = ({ explorerId, art, troops, troopsFact }: DockArmy): UnitDetailsSubject => {
  const { setup } = useGame();
  const gameId = configManager.getActiveGameId();
  const row = setup.store.get("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(explorerId) });
  return {
    role: "player",
    name: sharedWords.frontierTroopNames[troopsFact.category].other,
    art,
    category: troopsFact.category,
    strength: troops,
    figures: troopFigures(setup.store, gameId),
    staminaCosts: row && armyStaminaCosts(setup.store, row),
  };
};

const useArmyDelete = (explorerId: number, deleted: () => void) => {
  const { setup, account } = useGame();
  const allowed = useUIStore(canIssueOrders);
  const busy = useInFlight("army", explorerId) !== undefined;
  const [asked, setAsked] = useState(false);
  const remove = async () => {
    const signer = account.account;
    if (!signer || busy) return;
    try {
      const sent = await sendOnce("army", explorerId, { order: "use" }, () =>
        setup.systemCalls.explorer_delete({ signer, explorer_id: explorerId }),
      ).then(playOnApplied("army.delete"));
      if (sent) deleted();
    } catch (error) {
      toast.failed(error, words.armyManagement.deleteFailed);
    }
  };
  return {
    asking: asked ? { busy, remove: () => void remove(), cancel: () => setAsked(false) } : undefined,
    askButton: (look: HudLook): UiNode | null =>
      allowed ? deleteAsk(look, words.armyManagement.remove, () => setAsked(true), busy) : null,
  };
};

export const useOwnArmyPanel = (army: DockArmy, close: () => void): ArmyPanelView => {
  const { explorerId, ethereal, nextRefill } = army;
  const refill = useArmyRefill(army);
  const fill = useHeldItemOnArmy("FillRelics", explorerId, useArmyFillPress(explorerId, ethereal));
  const deletion = useArmyDelete(explorerId, close);
  const isBesideTheMap = useFrameForm() === "desktop";
  const wayDown = useWayDownView(isBesideTheMap ? explorerId : null);
  return {
    side: "own",
    label: army.label,
    unit: useOwnUnit(army),
    army: { ...army, category: army.troopsFact.category },
    bane: useBaneCut("Traveller") ?? undefined,
    oaths: useOathsView(explorerId),
    relics: useRelicDock(explorerId),
    refill: refill && {
      control: (look) => heldItemButton(refill, look, nextRefill ? words.shop.refillGives(nextRefill) : undefined),
    },
    asking: deletion.asking,
    foot: (look) => {
      const remove = deletion.askButton(look);
      const relics = fill && heldItemButton(fill, look);
      const kept = (remove || relics) && row([remove, column([], { grow: 1 }), relics], { gap: 8, align: "center" });
      return [
        column(
          [wayDown?.entry && wayDownLine(look, wayDown.entry), wayDown && row([wayDownButton(look, wayDown, 1)]), kept],
          { gap: 12, grow: 1 },
        ),
      ];
    },
    close,
  };
};
