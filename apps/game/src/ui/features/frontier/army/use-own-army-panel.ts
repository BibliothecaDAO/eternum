import { useState } from "react";

import { playOnApplied } from "@/audio/sound-cues";
import { useGame } from "@/hooks/context/game-context";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { image, type UiNode } from "@/three/ui/ui-node";
import { shopItemMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { canIssueOrders } from "@/utils/can-issue-orders";

import { configManager } from "@bibliothecadao/eternum";
import { sharedWords } from "@bibliothecadao/types";
import { useBaneCut } from "../day/bane-mark";
import { armyStaminaCosts, troopFigures } from "../deploy/troop-figures";
import type { DockArmy } from "../hud/dock-armies";
import { useArmyFillPress } from "../relics/use-army-fill-press";
import { useRelicDock } from "../relics/use-relic-dock";
import { useHeldItemCommands } from "../shop/held-item";
import { type HeldItemView, useHeldItemOnArmy } from "../shop/use-held-item";
import { useArmySpire } from "../spire-card";
import type { UnitDetailsSubject } from "../troops/unit-details";
import { useAccountItemCount } from "../value/shop-items";
import { staminaRefillPress } from "./army-refill";
import type { ArmyPanelView } from "./army-screen";
import { heroText } from "./oath-details";
import { useHeldOaths } from "./oath-slots";

const heldItemButton = ({ item, uses, label, busy, disabled, press }: HeldItemView, look: HudLook): UiNode => {
  const button = kitOf(look).button(label, press, {
    kind: uses ? "primary" : "secondary",
    size: "small",
    iconUrl: iconUrl(shopItemMeaning(item)),
    end: uses ? undefined : image(iconUrl("shop"), 14),
    busy,
    disabled,
  });
  const told = { "data-held-item": item, "data-held-item-press": uses ? "use" : "shop" };
  return {
    ...button,
    element: button.element && { ...button.element, attributes: { ...button.element.attributes, ...told } },
  };
};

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

const useOathsView = (explorerId: number): ArmyPanelView["oaths"] => {
  const held = useHeldOaths(explorerId);
  const [hint, setHint] = useState(false);
  if (!held) return null;
  return {
    held: held.oaths.map(({ icon, name, effect, badge }) => ({
      icon,
      name,
      effect,
      figure: heroText(badge.hero),
      unit: badge.unit,
    })),
    slots: held.slots,
    most: held.most,
    hint,
    toggleHint: () => setHint((shown) => !shown),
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
      allowed
        ? kitOf(look).button(words.armyManagement.remove, () => setAsked(true), {
            kind: "danger",
            size: "small",
            iconUrl: iconUrl("trash"),
            disabled: busy,
          })
        : null,
  };
};

export const useOwnArmyPanel = (army: DockArmy, close: () => void): ArmyPanelView => {
  const { explorerId, ethereal, stamina, nextRefill } = army;
  const commands = useHeldItemCommands();
  const refill = useHeldItemOnArmy(
    "StaminaRefill",
    explorerId,
    staminaRefillPress(army, commands, useAccountItemCount("StaminaRefill")),
  );
  const fill = useHeldItemOnArmy("FillRelics", explorerId, useArmyFillPress(explorerId, ethereal));
  const openSpire = useArmySpire(explorerId);
  const deletion = useArmyDelete(explorerId, close);
  return {
    label: army.label,
    side: "own",
    unit: useOwnUnit(army),
    army: { ...army, category: army.troopsFact.category },
    bane: useBaneCut("Traveller") ?? undefined,
    oaths: useOathsView(explorerId),
    relics: useRelicDock(explorerId, false),
    refill: refill && {
      control: (look) => heldItemButton(refill, look),
      next:
        stamina && nextRefill ? { gain: nextRefill, line: words.shop.nextRefill(nextRefill, stamina.max) } : undefined,
    },
    asking: deletion.asking,
    foot: (look) => [
      fill && heldItemButton(fill, look),
      openSpire && kitOf(look).button(words.spire.title, openSpire, { kind: "primary", iconUrl: iconUrl("spire") }),
      deletion.askButton(look),
    ],
    close,
  };
};
