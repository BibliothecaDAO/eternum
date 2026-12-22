import { type AspectId, catalogOrder, formatAmount } from "@bibliothecadao/types";

import { medallion, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { invitedFirst, type AspectOffer } from "@/ui/features/game-entry/aspect-offer";

const SIZE = { phone: { disc: 62, step: 88 }, desktop: { disc: 76, step: 132 } };

export interface AspectChoice {
  chosen: AspectId | null;
  offered: AspectOffer | null;
  choose: ((aspect: AspectId) => void) | null;
  order?: number | null;
  members?: ((aspect: AspectId) => number) | null;
}

export const aspectRow = ({ chosen, offered, choose, order = null, members }: AspectChoice, phone: boolean): UiBox => {
  const { disc, step } = SIZE[phone ? "phone" : "desktop"];
  const aspect = (id: AspectId, name: string): UiBox => {
    const isChosen = chosen === id;
    const kept = isChosen && order !== null ? order : null;
    return medallion({
      key: `aspect-${id}`,
      iconUrl: iconUrl(aspectMeaning(id)),
      name,
      size: disc,
      width: step,
      chosen: isChosen,
      label: kept === null ? name : `${name}, ${catalogOrder(kept).fullOrderName}`,
      badgeUrl: kept === null ? undefined : iconUrl(orderMeaning(kept)),
      count: members ? { iconUrl: iconUrl("person"), word: formatAmount(members(id)) } : undefined,
      press: choose ? () => choose(id) : undefined,
    });
  };
  return column(
    [
      offered && text(words.aspectStep.invitedBy(offered.sender), outlined(TYPE.label), TONE.gold, { lines: 1 }),
      row(
        invitedFirst(offered).map(({ id, name }) => aspect(id, name)),
        { element: { tag: "section", label: words.aspectStep.title } },
      ),
    ],
    { gap: 4, align: "center" },
  );
};
