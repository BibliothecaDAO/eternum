import { useUIStore } from "@/hooks/store/use-ui-store";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiNode } from "@/three/ui/ui-node";
import { dropNextOrder } from "@/three/scenes/worldmap-next-order";
import { requestOrderAt } from "@/three/scenes/worldmap-order-request";
import { words } from "@/ui/design-system/kit/words";

import { useArmyRefill } from "../army/army-refill";
import { useArmyOrder } from "../hud/army-order";
import type { DockArmy } from "../hud/dock-armies";
import { useEnterConfirms } from "../hud/enter-confirms";
import { heldItemButton } from "../shop/held-item-button";
import type { HeldItemView } from "../shop/use-held-item";
import { nextOrderTray, orderTray } from "./order-tray";
import { orderView } from "./order-view";

type TrayDrawing = (look: HudLook, width: number) => UiNode;

export const useTrayView = (stands: boolean, armies: readonly DockArmy[]): TrayDrawing | null => {
  const order = useArmyOrder();
  const selectedId = useUIStore((state) => state.entityActions.selectedEntityId);
  const nextOrder = useUIStore((state) => state.entityActions.nextOrder);
  const army = armies.find(({ explorerId }) => explorerId === selectedId) ?? null;
  const refill = useArmyRefill(army);
  const go = order && army ? () => requestOrderAt(order.target) : undefined;
  const cancel = () => useUIStore.getState().updateEntityActionHoveredHex(null);
  const goes = order && go && orderView(order, { go, cancel }).go;
  useEnterConfirms((stands && goes) || undefined);

  if (!stands || !army) return null;
  if (order && go)
    return (look, width) =>
      orderTray(
        look,
        orderView(order, { go, cancel, refill: refill ? refillButton(look, refill, army.nextRefill) : undefined }),
        width,
      );
  if (nextOrder?.entityId === army.explorerId)
    return (look, width) => nextOrderTray(look, () => dropNextOrder("cancelled", army.explorerId), width);
  return null;
};

const refillButton = (look: HudLook, refill: HeldItemView, gain: number | undefined): UiNode =>
  heldItemButton(refill, look, gain ? words.shop.refillGives(gain) : undefined);
