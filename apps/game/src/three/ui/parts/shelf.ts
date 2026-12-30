import { row, type UiBox } from "../ui-node";

interface ShelfOptions {
  key: string;
  label: string;
  width: number;
  gap: number;
  inSight: number;
  count: number;
  cards: (cardWidth: number) => readonly UiBox[];
  chosen: number;
}

const HALF_A_CARD = 0.5;

const steppedTo = (index: number, last: number, pressed: string): number | null => {
  const steps: Readonly<Record<string, number>> = {
    ArrowRight: Math.min(last, index + 1),
    ArrowLeft: Math.max(0, index - 1),
    Home: 0,
    End: last,
  };
  return steps[pressed] ?? null;
};

export const shelf = ({ key, label, width, gap, inSight, count, cards, chosen }: ShelfOptions): UiBox => {
  const seen = count > inSight ? inSight - HALF_A_CARD : inSight;
  const cardWidth = (width - gap * (Math.ceil(seen) - 1)) / seen;
  const entry = Math.max(0, chosen);
  const drawn = cards(cardWidth);
  const nameOf = (index: number) => String(drawn[index]!.key ?? index);
  const standing = drawn.map(
    (card, index): UiBox => ({
      ...card,
      element: card.element && {
        ...card.element,
        attributes: { ...card.element.attributes, tabindex: index === entry ? "0" : "-1" },
        showWhen: index === chosen ? "chosen" : undefined,
        steer: (pressed) => {
          const next = steppedTo(index, count - 1, pressed);
          return next === null ? null : nameOf(next);
        },
      },
    }),
  );
  const cutAtEachSide = (seen - Math.floor(seen) + 1) / 2;
  const chosenInSight = (entry - 1) * (cardWidth + gap) - gap - cutAtEachSide * cardWidth;
  return row(standing, {
    key,
    width,
    gap,
    justify: "center",
    scroll: { across: true, stands: { at: chosenInSight, moved: () => {} } },
    element: { tag: "div", label, attributes: { role: "group" } },
  });
};
