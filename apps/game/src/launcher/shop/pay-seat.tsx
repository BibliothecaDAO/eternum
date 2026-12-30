import { createContext, type ReactNode, useContext } from "react";

import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { panel } from "@/three/ui/ui-kit";
import type { UiPageSize } from "@/three/ui/parts/page";
import { sizeWithin } from "@/three/ui/ui-layout";
import { stack } from "@/three/ui/ui-node";
import { onItsSeat } from "@/three/ui/ui-window";

import { words } from "@/ui/design-system/kit/words";

import { placeMeasures, roomOnBar } from "../place-frame";
import type { SmallWindow } from "../windows/small-window";
import { WindowSeat } from "../windows/window-seat";
import { shopBanner } from "./shop-banner";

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

type Stage = "choosing" | "asking" | "sent" | "opened";

const paymentBanner = (order: ShopOrder, bonus: number | null) => {
  const { art, title } = purchaseShowcase(order, bonus);
  const cost = words.fragmentsPage.price(purchaseSummary(order).cents);
  return (heading: string) => ({
    ...shopBanner(art),
    eyebrow: words.shop.listed([heading === title ? words.shop.title : title, cost]),
  });
};

const seated =
  (order: ShopOrder | null, bonus: number | null, stage: Stage) =>
  (shown: SmallWindow): SmallWindow => ({
    ...shown,
    dialog: (page) => {
      const banner = stage === "choosing" && order !== null ? paymentBanner(order, bonus) : undefined;
      if (!page.phone) return shown.dialog({ ...page, banner });
      const { width, top } = counterBox(page);
      const room = page.height - PHONE_EDGE - top;
      const inside = banner ? width : Math.min(width, DELIVERED_WIDTH);
      const step = onItsSeat(shown.dialog({ ...page, width: inside, height: room, seated: true, banner }));
      const own = sizeWithin(step, inside).height;
      const height = room - own < LEAST_STEP_ABOVE ? room : own;
      const inFront = stack([step], { width, height, justify: "center" });
      return panel({ face: "pane", width, height, body: [inFront] });
    },
  });

const CounterStands = createContext(false);

export const BesideTheCounter = ({ children }: { children: ReactNode }) => (
  <CounterStands.Provider value>{children}</CounterStands.Provider>
);

export const PaySeat = ({
  order,
  questBonusPercent,
  stage = "choosing",
  children,
}: {
  order: ShopOrder | null;
  questBonusPercent: number | null;
  stage?: Stage;
  children: ReactNode;
}) => {
  const counterStands = useContext(CounterStands);
  const isSeated = counterStands && (order !== null || stage !== "choosing");
  return (
    <WindowSeat.Provider value={isSeated ? seated(order, questBonusPercent, stage) : null}>
      {children}
    </WindowSeat.Provider>
  );
};
