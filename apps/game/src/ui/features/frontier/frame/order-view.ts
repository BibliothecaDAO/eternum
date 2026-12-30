import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { formatDuration, formatShort } from "@bibliothecadao/types";

import { type ArmyOrder, type Cost, isCovered } from "../hud/army-order";
import type { OrderCostView, OrderTrayView } from "./order-tray";

const costView = (
  icon: "stamina" | "wheat",
  label: string,
  cost: Cost,
  after: (held: number) => string,
): OrderCostView => {
  const { held, wait } = cost;
  if (held !== undefined && isCovered(cost)) return { icon, label, covered: true, value: after(held) };
  return {
    icon,
    label,
    covered: false,
    value: words.heldAgainstNeed(held, cost.cost),
    wait: wait === undefined ? undefined : wait === "never" ? words.noProduction : formatDuration(wait),
  };
};

export const orderView = (
  { kind, stamina, wheat, guardGrowth, ambush }: ArmyOrder,
  { go, cancel, refill }: { go: () => void; cancel: () => void; refill?: UiNode },
): OrderTrayView => ({
  kind,
  costs: [
    costView("stamina", words.stamina, stamina, (held) => `${held} → ${held - stamina.cost}`),
    costView("wheat", words.wheat, wheat, () => `−${formatShort(wheat.cost)}`),
  ],
  risk: guardGrowth ? words.guardsLarger(guardGrowth) : undefined,
  warning: ambush && words.ambush[ambush],
  refill: isCovered(stamina) ? undefined : refill,
  go: isCovered(stamina) && isCovered(wheat) ? go : undefined,
  cancel,
});
