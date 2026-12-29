import { createContext, type ReactNode, useContext } from "react";

import { purchaseShowcase, purchaseSummary } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { iconButton, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import type { UiPageSize } from "@/three/ui/parts/page";
import { sizeWithin } from "@/three/ui/ui-layout";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { HEAD_KEY, onItsSeat } from "@/three/ui/ui-window";
import { iconUrl } from "@/ui/design-system/icon-meaning";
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
  phone: { stallInSight: 156, least: 330 },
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

const GOOD = { phonePicture: 68, phoneHeight: 80 } as const;
const PHONE_EDGE = 6;
const HEAD_TOP = 14;
const DELIVERED_WIDTH = 480;
const SIDE = 24;
const LEAST_STEP_ABOVE = 60;

const goodOnTop = (order: ShopOrder, bonus: number | null, width: number): UiBox => {
  const { art, title } = purchaseShowcase(order, bonus);
  return row([image(art, GOOD.phonePicture), text(title, TYPE.strongLarge, TONE.ink, { lines: 2, shrink: true })], {
    width,
    height: GOOD.phoneHeight,
    gap: 12,
    align: "center",
    pad: [14, SIDE, 0, SIDE],
  });
};

const downToTheFoot = (at: CounterBox, page: UiPageSize): CounterBox => ({
  ...at,
  height: page.height - PHONE_EDGE - at.top,
});

type Stage = "choosing" | "asking" | "sent" | "opened";

const seated =
  (order: ShopOrder | null, bonus: number | null, stage: Stage) =>
  (shown: SmallWindow): SmallWindow => ({
    ...shown,
    dialog: (page) => {
      if (!page.phone) {
        if (stage !== "choosing" || order === null) return shown.dialog(page);
        const { art, title } = purchaseShowcase(order, bonus);
        const cost = words.fragmentsPage.price(purchaseSummary(order).cents);
        return shown.dialog({ ...page, banner: { ...shopBanner(art), eyebrow: words.shop.listed([title, cost]) } });
      }
      const at = downToTheFoot(counterBox(page), page);
      const choosing = stage === "choosing" && order !== null;
      const inside = (): UiBox => {
        if (!choosing) {
          const width = Math.min(at.width, DELIVERED_WIDTH);
          const parcel = onItsSeat(shown.dialog({ ...page, width, height: at.height, seated: "closing" }));
          return { ...parcel, offset: [(at.width - width) / 2, 0] };
        }
        const { title } = purchaseShowcase(order, bonus);
        const step = onItsSeat(
          shown.dialog({ ...page, width: at.width, height: at.height - GOOD.phoneHeight, seated: "open" }),
        );
        const way =
          step.element?.label === title
            ? {
                ...step,
                children: step.children.filter((child) => child.key !== HEAD_KEY),
                pad: [0, 0, SIDE, 0] as const,
              }
            : step;
        return column([goodOnTop(order, bonus, at.width), way], { width: at.width });
      };
      const step = inside();
      const { width } = at;
      const own = sizeWithin(step, width).height;
      const height = at.height - own < LEAST_STEP_ABOVE ? at.height : own;
      const leave =
        choosing &&
        shown.close &&
        row([iconButton(words.close, iconUrl("close"), shown.close, { kind: "close" })], {
          width: width - SIDE,
          justify: "end",
          offset: [0, HEAD_TOP],
        });
      const inFront = stack([step, leave], { width, height });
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
