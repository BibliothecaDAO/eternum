import { useUIStore } from "@/hooks/store/use-ui-store";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { row, text, type UiNode } from "@/three/ui/ui-node";
import { dropNextOrder } from "@/three/scenes/worldmap-next-order";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { canIssueOrders } from "@/utils/can-issue-orders";
import { useState } from "react";

import { oathSocket } from "../army/army-parts";
import { useArmyRefill } from "../army/army-refill";
import { useHeldOaths } from "../army/use-held-oaths";
import { useArmyOrder } from "../hud/army-order";
import type { DockArmy } from "../hud/dock-armies";
import { useEnterConfirms } from "../hud/enter-confirms";
import { heldItemButton } from "../shop/held-item-button";
import type { HeldItemView } from "../shop/use-held-item";
import { useArmySpire } from "../spire-card";
import { armyTray } from "./army-slots";
import type { BaneCut } from "./bane-cut";
import { nextOrderTray, orderTray } from "./order-tray";
import { orderView } from "./order-view";
import { armyView, useOathsWaiting } from "./use-army-views";

type TrayDrawing = (look: HudLook, roll: FigureRoll, width: number, maxHeight: number) => UiNode;

export const useTrayView = (
  stands: boolean,
  armies: readonly DockArmy[],
  openArmy: ((explorerId: number) => void) | undefined,
  staminaCut: BaneCut | undefined,
): TrayDrawing | null => {
  const order = useArmyOrder();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const nextOrder = useUIStore((state) => state.entityActions.nextOrder);
  const ordersAllowed = useUIStore(canIssueOrders);
  const army = armies.find(({ explorerId }) => explorerId === selectedId) ?? null;
  const oathWaiting = useOathsWaiting();
  const refill = useArmyRefill(army);
  const openSpire = useArmySpire(army?.explorerId ?? 0);
  const oaths = useOathsRow(army?.explorerId ?? 0);
  const go = order && army ? () => requestOrderAt(order.target) : undefined;
  const cancel = () => useUIStore.getState().updateEntityActionHoveredHex(null);
  const goes = order && go && orderView(order, { go, cancel }).go;
  useEnterConfirms((stands && goes) || undefined);

  if (!stands || !army) return null;
  if (order && go)
    return (look, _roll, width) =>
      orderTray(
        look,
        orderView(order, { go, cancel, refill: refill ? refillButton(look, refill, army.nextRefill) : undefined }),
        width,
      );
  if (nextOrder?.entityId === army.explorerId)
    return (look, _roll, width) => nextOrderTray(look, () => dropNextOrder("cancelled", army.explorerId), width);
  if (!ordersAllowed || !openArmy || stands) return null;
  return (look, roll, width, maxHeight) =>
    armyTray(
      look,
      {
        army: armyView(army, roll, {
          side: "own",
          selected: true,
          oathWaiting: oathWaiting(army.explorerId),
          pick: undefined,
          staminaCut,
        }),
        oaths: oaths?.(look),
        verbs: [
          ...(refill ? [refillButton(look, refill, army.nextRefill)] : []),
          ...(openSpire
            ? [kitOf(look).button(words.spire.title, openSpire, { kind: "primary", iconUrl: iconUrl("spire") })]
            : []),
        ],
        details: () => openArmy(army.explorerId),
        close: () => useUIStore.getState().deselectEntity(),
      },
      width,
      maxHeight,
    );
};

const refillButton = (look: HudLook, refill: HeldItemView, gain: number | undefined): UiNode =>
  heldItemButton(refill, look, gain ? words.shop.refillGives(gain) : undefined);

const useOathsRow = (explorerId: number): ((look: HudLook) => UiNode) | null => {
  const held = useHeldOaths(explorerId);
  const [hinted, setHinted] = useState<number | null>(null);
  if (!held || held.oaths.length === 0) return null;
  const { oaths, slots, most } = held;
  const hint = hinted === explorerId;
  return (look) => {
    const { type, tone } = look;
    const sockets = Array.from({ length: most }, (_, index) => {
      const socket = oaths[index] ?? (index < slots ? "open" : "locked");
      return oathSocket(socket, look, () => setHinted(hint ? null : explorerId));
    });
    return row(
      [
        text(words.unitDetails.oaths, type.label, tone.muted, { silent: true }),
        text(words.researchTree.oathsHeld(oaths.length, slots), type.labelStrong, tone.ink, {
          silent: true,
        }),
        ...sockets,
        hint &&
          text(words.researchTree.oathEarn, type.label, tone.ink, {
            element: { tag: "p", attributes: { role: "status" } },
          }),
      ],
      {
        gap: 6,
        wrap: true,
        align: "center",
        element: {
          tag: "div",
          label: words.researchTree.oathSlots(slots),
          attributes: { role: "group", "data-oath-slots": String(slots) },
        },
      },
    );
  };
};
