import { type AspectId, catalogOrder, formatAmount } from "@bibliothecadao/types";

import { outlined, plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { invitedFirst, type AspectOffer } from "@/ui/features/game-entry/aspect-offer";

const PERSON = 14;
const SIZE = { phone: { disc: 62, step: 88 }, desktop: { disc: 76, step: 132 } };

export interface AspectChoice {
  chosen: AspectId | null;
  offered: AspectOffer | null;
  choose: ((aspect: AspectId) => void) | null;
  order?: number | null;
  members?: ((aspect: AspectId) => number) | null;
}

const roundPicture = (url: string, across: number, chosen = false) =>
  plate(stack([image(url, across * 0.62)], { width: across, height: across, align: "center", justify: "center" }), {
    face: "round",
    chosen,
  });

const orderBadge = (order: number, disc: number) => roundPicture(iconUrl(orderMeaning(order)), disc * 0.46);

export const aspectRow = ({ chosen, offered, choose, order = null, members }: AspectChoice, phone: boolean): UiBox => {
  const { disc, step } = SIZE[phone ? "phone" : "desktop"];
  const button = (id: AspectId, name: string): UiBox =>
    column(
      [
        stack(
          [
            roundPicture(iconUrl(aspectMeaning(id)), disc, chosen === id),
            order !== null && chosen === id && stack([orderBadge(order, disc)], { offset: [disc * 0.64, -disc * 0.1] }),
          ],
          { width: disc, height: disc },
        ),
        text(name, outlined(TYPE.tab), TONE.ink, { lines: 1 }),
        members &&
          row(
            [
              image(iconUrl("person"), PERSON),
              text(formatAmount(members(id)), outlined(TYPE.label), TONE.ink, { lines: 1 }),
            ],
            { gap: 4, align: "center" },
          ),
      ],
      {
        key: `aspect-${id}`,
        width: step,
        gap: 4,
        align: "center",
        element: {
          tag: "button",
          label: order !== null && chosen === id ? `${name}, ${catalogOrder(order).fullOrderName}` : name,
          voice: "click",
          attributes: { "aria-pressed": String(chosen === id), ...(!choose && { disabled: "" }) },
          ...(choose && { press: () => choose(id) }),
        },
      },
    );
  return column(
    [
      offered && text(words.aspectStep.invitedBy(offered.sender), outlined(TYPE.label), TONE.gold, { lines: 1 }),
      row(
        invitedFirst(offered).map(({ id, name }) => button(id, name)),
        { element: { tag: "section", label: words.aspectStep.title } },
      ),
    ],
    { gap: 4, align: "center" },
  );
};
