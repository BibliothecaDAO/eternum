import { createContext, type ReactNode, useContext } from "react";

import { purchaseShowcase } from "@/shell/shop/fragment-payment";
import type { ShopOrder } from "@/shell/shop/fragments-route";
import { button, iconButton, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import type { UiPageSize } from "@/three/ui/parts/page";
import { sizeWithin } from "@/three/ui/ui-layout";
import { HEAD_KEY } from "@/three/ui/ui-mist-memory";
import { column, image, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { onItsSeat } from "@/three/ui/ui-window";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { placeMeasures, underHead } from "../place-frame";
import type { SmallWindow } from "../windows/small-window";
import { WindowSeat } from "../windows/window-seat";
import { insideLines } from "./stall-shelf";

interface CounterBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

const COUNTER = {
  phone: { stallInSight: 128, least: 330, lift: 0, foot: 100 },
  desktop: { width: 850, lift: 20, foot: 120 },
} as const;

export const counterBox = ({ width: across, height: tall, phone }: UiPageSize): CounterBox => {
  const { side } = placeMeasures(phone);
  const { top: headFoot } = underHead(phone);
  const foot = tall - COUNTER[phone ? "phone" : "desktop"].foot;
  const width = phone ? across - 2 * side : COUNTER.desktop.width;
  const { stallInSight, least } = COUNTER.phone;
  const top = phone
    ? Math.max(headFoot, Math.min(headFoot + stallInSight, foot - least))
    : headFoot - COUNTER.desktop.lift;
  return { left: across - side - width, top, width, height: foot - top };
};

const GOOD = { width: 324, picture: 190, phonePicture: 68, phoneHeight: 80 } as const;
const PHONE_EDGE = 6;
const HEAD_TOP = 14;
const DELIVERED_WIDTH = 480;
const SIDE = 24;
const HEADLESS_TOP = 56;
const LEAST_STEP_ABOVE = 60;
const COUNTER_LIFT = 20;
const COUNTER_FOOT = 24;

const offsetTo = ({ left, top, width, height }: CounterBox, page: UiPageSize): [number, number] => [
  left - (page.width - width) / 2,
  top - (page.phone ? page.height - PHONE_EDGE - height : (page.height - height) / 2),
];

const goodOnTheLeft = (order: ShopOrder, bonus: number | null): UiBox => {
  const { art, title, rewards } = purchaseShowcase(order, bonus);
  return column(
    [
      row([image(art, GOOD.picture)], { justify: "center" }),
      text(title, TYPE.strongLarge, TONE.ink, { lines: 2, align: "center" }),
      column(insideLines(rewards)),
    ],
    {
      width: GOOD.width,
      gap: 8,
      pad: [24, 12, 12, 20],
    },
  );
};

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

const leaveWord = (word: string, close: () => void): UiNode => button(word, close, { kind: "bare", size: "small" });

const closeMark = (close: () => void): UiBox => iconButton(words.close, iconUrl("close"), close, { kind: "close" });

const downToTheFoot = (at: CounterBox, page: UiPageSize): CounterBox => ({
  ...at,
  height: page.height - PHONE_EDGE - at.top,
});

const asTallAs = (inside: UiBox, at: CounterBox): CounterBox => {
  const own = sizeWithin(inside, at.width).height;
  const height = at.height - own < LEAST_STEP_ABOVE ? at.height : own;
  return { ...at, height, top: at.top + at.height - height };
};

const upToTheContent = (inside: UiBox, at: CounterBox, lift: number): CounterBox => ({
  ...at,
  height: Math.min(at.height, sizeWithin(inside, at.width).height + lift + COUNTER_FOOT),
});

const titleInTheMiddle = (dialog: UiBox): UiBox => ({
  ...dialog,
  children: dialog.children.map((child) =>
    child.key === HEAD_KEY && child.kind === "box"
      ? { ...child, justify: "center", children: child.children.map((part) => ({ ...part, grow: undefined })) }
      : child,
  ),
});

type Stage = "choosing" | "asking" | "sent" | "opened";

const withoutHead = (dialog: UiBox, phone: boolean): UiBox => ({
  ...dialog,
  children: dialog.children.filter((child) => !child || child.key !== HEAD_KEY),
  pad: [phone ? 0 : HEADLESS_TOP, 0, SIDE, 0],
});

const leaving = (stage: Stage, { close }: SmallWindow, { width }: CounterBox, phone: boolean): UiNode | false => {
  if (!close || stage === "opened") return false;
  const way = phone ? closeMark(close) : leaveWord(stage === "choosing" ? words.cancel : words.close, close);
  return row([way], { width: width - SIDE, justify: "end", offset: [0, phone ? HEAD_TOP : HEAD_TOP + 10] });
};

const seated =
  (order: ShopOrder | null, bonus: number | null, stage: Stage) =>
  (shown: SmallWindow): SmallWindow => ({
    ...shown,
    dialog: (page) => {
      const { phone } = page;
      const at = phone ? downToTheFoot(counterBox(page), page) : counterBox(page);
      const closesItself = stage !== "choosing";
      const drawnIn = (width: number, height: number) =>
        onItsSeat(shown.dialog({ width, height, phone, seated: phone && closesItself ? "closing" : "open" }));
      const inside = (): UiBox => {
        if (stage !== "choosing" || order === null) {
          const width = Math.min(at.width, DELIVERED_WIDTH);
          const parcel = phone ? drawnIn(width, at.height) : titleInTheMiddle(drawnIn(width, at.height));
          return { ...parcel, offset: [(at.width - width) / 2, phone ? 0 : COUNTER_LIFT] };
        }
        const { title } = purchaseShowcase(order, bonus);
        const step = phone
          ? drawnIn(at.width, at.height - GOOD.phoneHeight)
          : drawnIn(at.width - GOOD.width, at.height);
        const way = step.element?.label === title ? withoutHead(step, phone) : step;
        if (phone) return column([goodOnTop(order, bonus, at.width), way], { width: at.width });
        return row([goodOnTheLeft(order, bonus), way], {
          align: "start",
        });
      };
      const step = inside();
      const box = phone ? asTallAs(step, at) : upToTheContent(step, at, closesItself ? COUNTER_LIFT : 0);
      const { width, height } = box;
      const inFront = stack([step, !(phone && closesItself) && leaving(stage, shown, at, phone)], { width, height });
      return { ...panel({ face: "pane", width, height, body: [inFront] }), offset: offsetTo(box, page) };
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
