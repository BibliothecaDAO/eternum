import { aspectName, type AspectId, ordersOfAspect } from "@bibliothecadao/types";

import { button, card, cardGrid, read } from "@/three/ui/ui-kit";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { windowBanner, type SmallWindow, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const CREST = 56;

interface OrderWindowFacts {
  aspect: AspectId;
  picked: number | null;
  pick: (order: number) => void;
  confirm: () => void;
  close: () => void;
}

const orderWindow = ({ aspect, picked, pick, confirm, close }: OrderWindowFacts): SmallWindow => {
  const choices = ordersOfAspect(aspect);
  const chosen = choices.find(({ orderId }) => orderId === picked);
  return smallWindow({
    banner: windowBanner("season-citadel", aspectMeaning(aspect), aspectName(aspect)),
    title: words.preseason.orderTitle,
    close,
    body: (width) => [
      read(words.preseason.orderLine(aspectName(aspect))),
      read(words.aspectStep.orderBinds),
      cardGrid(
        choices.map(({ orderId, fullOrderName }) =>
          card({
            key: `order-${orderId}`,
            title: fullOrderName,
            pictureUrl: iconUrl(orderMeaning(orderId)),
            pictureSize: CREST,
            chosen: picked === orderId,
            press: () => pick(orderId),
          }),
        ),
        { width, across: 2, gap: 10 },
      ),
    ],
    actions: [
      button(chosen ? words.preseason.playAs(chosen.orderName) : words.preseason.orderTitle, confirm, {
        kind: "primary",
        disabled: !chosen,
      }),
    ],
  });
};

export const OrderWindow = (facts: OrderWindowFacts) => {
  useSmallWindow(orderWindow(facts));
  return null;
};
