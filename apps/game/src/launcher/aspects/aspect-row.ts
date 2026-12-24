import { type AspectId, catalogOrder, formatAmount } from "@bibliothecadao/types";

import { badge, card, outlined, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox } from "@/three/ui/ui-node";
import { textWidth } from "@/three/ui/ui-type";
import { aspectMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { invitedFirst, type AspectOffer } from "@/ui/features/game-entry/aspect-offer";

const SIZE = { phone: { sign: 48, most: 78, gap: 4 }, desktop: { sign: 60, most: 96, gap: 8 } } as const;

export interface AspectChoice {
  chosen: AspectId | null;
  offered: AspectOffer | null;
  choose: ((aspect: AspectId) => void) | null;
  order?: number | null;
  members?: ((aspect: AspectId) => number) | null;
}

export const aspectRow = (
  { chosen, offered, choose, order = null, members }: AspectChoice,
  phone: boolean,
  room = Infinity,
): UiBox => {
  const { sign, most, gap } = SIZE[phone ? "phone" : "desktop"];
  const offers = invitedFirst(offered);
  const width = Math.min(most, Math.floor((room - gap * (offers.length - 1)) / offers.length));
  const widthOf = phone && Number.isFinite(room) ? widthsByWord(offers, width) : () => width;
  const aspect = (id: AspectId, name: string): UiBox => {
    const isChosen = chosen === id;
    const kept = isChosen && order !== null ? order : null;
    return card({
      key: `aspect-${id}`,
      width: widthOf(name),
      title: name,
      label: kept === null ? name : `${name}, ${catalogOrder(kept).fullOrderName}`,
      pictureUrl: iconUrl(aspectMeaning(id)),
      pictureSize: sign,
      chosen: isChosen,
      corner:
        kept === null ? undefined : badge({ iconUrl: iconUrl(orderMeaning(kept)), size: "large", face: "outlined" }),
      foot: members ? membersLine(members(id)) : undefined,
      press: choose ? () => choose(id) : undefined,
    });
  };
  return column(
    [
      offered && text(words.aspectStep.invitedBy(offered.sender), outlined(TYPE.label), TONE.gold, { lines: 1 }),
      row(
        offers.map(({ id, name }) => aspect(id, name)),
        { gap, align: "stretch", element: { tag: "section", label: words.aspectStep.title } },
      ),
    ],
    { gap: 6, align: "center" },
  );
};

const widthsByWord = (offers: readonly { name: string }[], even: number): ((name: string) => number) => {
  const wordOf = (name: string) => textWidth(name, TYPE.labelStrong);
  const allWords = offers.reduce((sum, { name }) => sum + wordOf(name), 0);
  const besideWord = even - allWords / offers.length;
  return (name) => Math.floor(wordOf(name) + besideWord);
};

const membersLine = (count: number): UiBox =>
  row([image(iconUrl("person"), 14), text(formatAmount(count), TYPE.label, TONE.ink)], {
    gap: 4,
    align: "center",
    justify: "center",
  });
