import { createContext, type ReactNode, useContext } from "react";

import { purchaseSummary, purchaseTitle } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { windowKit } from "@/three/game-ui/window-kit";
import type { UiPageSize } from "@/three/ui/parts/page";
import { sizeWithin } from "@/three/ui/ui-layout";
import { stack, text } from "@/three/ui/ui-node";
import { onItsSeat } from "@/three/ui/ui-window";

import { words } from "@/ui/design-system/kit/words";

import { placeMeasures, roomOnBar } from "../place-frame";
import type { SmallWindow } from "../windows/small-window";
import { WindowSeat } from "../windows/window-seat";

interface CounterBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const COUNTER = {
  phone: { stallInSight: 156, least: 410 },
  desktop: { width: 572, gap: 8 },
} as const;

export const counterBox = (page: UiPageSize): CounterBox => {
  const { width: across, phone } = page;
  const { side } = placeMeasures(phone);
  const { top: headFoot, foot } = roomOnBar(page);
  const width = phone ? across - 2 * side : Math.min(across - 2 * side, COUNTER.desktop.width);
  const { stallInSight, least } = COUNTER.phone;
  const top = phone
    ? Math.max(headFoot, Math.min(headFoot + stallInSight, foot - least))
    : headFoot + COUNTER.desktop.gap;
  return { left: across - side - width, top, width, height: foot - top };
};

const PHONE_EDGE = 6;
const DELIVERED_WIDTH = 480;
const LEAST_STEP_ABOVE = 60;

const paymentDetails = (order: ShopOrder) => {
  const { cents } = purchaseSummary(order);
  return text(
    words.shop.listed([purchaseTitle(order), words.fragmentsPage.price(cents)]),
    windowKit().look.type.strong,
    windowKit().look.tone.gold,
  );
};

const seated =
  (order: ShopOrder | null, atCounter: boolean) =>
  (shown: SmallWindow): SmallWindow => ({
    ...shown,
    dialog: (page) => {
      const context = order !== null ? paymentDetails(order) : undefined;
      if (!atCounter || !page.phone) return shown.dialog({ ...page, context });
      const { width, top } = counterBox(page);
      const room = page.height - PHONE_EDGE - top;
      const inside = context ? width : Math.min(width, DELIVERED_WIDTH);
      const step = onItsSeat(shown.dialog({ ...page, width: inside, height: room, seated: true, context }));
      const own = sizeWithin(step, inside).height;
      const height = room - own < LEAST_STEP_ABOVE ? room : own;
      const inFront = stack([step], { width, height, justify: "center" });
      return windowKit().panel({ face: "pane", width, height, body: [inFront] });
    },
  });

const CounterStands = createContext(false);

export const BesideTheCounter = ({ children }: { children: ReactNode }) => (
  <CounterStands.Provider value>{children}</CounterStands.Provider>
);

export const PaySeat = ({ order = null, children }: { order?: ShopOrder | null; children: ReactNode }) => {
  const atCounter = useContext(CounterStands);
  return <WindowSeat.Provider value={seated(order, atCounter)}>{children}</WindowSeat.Provider>;
};
