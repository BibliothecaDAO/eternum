import type { AspectId } from "@bibliothecadao/types";

import { plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { invitedFirst, type AspectOffer } from "@/ui/features/game-entry/aspect-offer";

import { outlined } from "../place-dressing";

const SIZE = { phone: { disc: 62, step: 88 }, desktop: { disc: 76, step: 132 } };

export interface AspectChoice {
  chosen: AspectId | null;
  offered: AspectOffer | null;
  choose: ((aspect: AspectId) => void) | null;
}

export const aspectRow = ({ chosen, offered, choose }: AspectChoice, phone: boolean): UiBox => {
  const { disc, step } = SIZE[phone ? "phone" : "desktop"];
  const button = (id: AspectId, name: string): UiBox =>
    column(
      [
        plate(
          stack([image(iconUrl(aspectMeaning(id)), disc * 0.62)], {
            width: disc,
            height: disc,
            align: "center",
            justify: "center",
          }),
          { face: "round", chosen: chosen === id },
        ),
        text(name, outlined(TYPE.tab), TONE.ink, { lines: 1 }),
      ],
      {
        key: `aspect-${id}`,
        width: step,
        gap: 4,
        align: "center",
        element: {
          tag: "button",
          label: name,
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
