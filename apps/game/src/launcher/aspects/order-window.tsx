import { aspectName, type AspectId, ordersOfAspect } from "@bibliothecadao/types";

import { button, card, cardGrid, read } from "@/three/ui/ui-kit";
import { iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { serviceFailure } from "../windows/service-failure";
import { type SmallWindow, smallWindow } from "../windows/small-window";
import { useSmallWindow } from "../windows/window-slot";

const CREST = 56;

export interface OrderWindowFacts {
  aspect: AspectId;
  picked: number | null;
  bindsForTheSeason: boolean;
  members: Readonly<Record<number, number>> | null;
  pick: (order: number) => void;
  confirm: { sending: boolean; retry: (() => void) | null; press: (() => void) | null };
  close: () => void;
}

const orderWindow = ({
  aspect,
  picked,
  bindsForTheSeason,
  members,
  pick,
  confirm,
  close,
}: OrderWindowFacts): SmallWindow => {
  const choices = ordersOfAspect(aspect);
  const chosen = choices.find(({ orderId }) => orderId === picked);
  return smallWindow({
    title: words.preseason.orderTitle,
    close,
    body: (width) => [
      read(words.preseason.orderLine(aspectName(aspect))),
      bindsForTheSeason && read(words.aspectStep.line),
      cardGrid(
        choices.map(({ orderId, fullOrderName }) =>
          card({
            key: `order-${orderId}`,
            title: fullOrderName,
            line: members ? words.aspectStep.members(members[orderId] ?? 0) : undefined,
            pictureUrl: iconUrl(orderMeaning(orderId)),
            pictureSize: CREST,
            inPanel: true,
            chosen: picked === orderId,
            press: () => pick(orderId),
          }),
        ),
        { width, across: 2, gap: 10 },
      ),
      confirm.retry && serviceFailure("season", confirm.retry),
    ],
    actions: [
      button(chosen ? words.preseason.playAs(chosen.orderName) : words.preseason.orderTitle, confirm.press, {
        kind: "primary",
        disabled: !chosen,
        busy: confirm.sending ? words.sending : undefined,
      }),
    ],
  });
};

export const OrderWindow = (facts: OrderWindowFacts) => {
  useSmallWindow(orderWindow(facts));
  return null;
};
