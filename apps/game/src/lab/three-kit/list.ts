import { column } from "@/three/ui/ui-node";
import type { PartSamples } from "./gallery";

const press = () => {};
const PLAYERS = Array.from({ length: 40 }, (_, index) => ({ index, own: index === 11 }));

export const listSamples: PartSamples = ({ kit, iconUrl, width }) =>
  [
    { key: "boxed", boxed: true },
    { key: "plain" },
    { key: "bare", bare: true, rowHeight: 42 },
    { key: "headed", rowHeight: 40, heads: { title: "Who", figures: ["Held", "Won"] } },
  ].map((shape) =>
    column(
      [
        kit.list({
          ...shape,
          entries: PLAYERS,
          isOwn: ({ own }) => own,
          rowOf: ({ index, own }) => ({
            key: `row-${index}`,
            lead: [kit.badge({ word: String(index + 1), face: "outlined", tint: "muted" })],
            title: own ? "Your row" : `Row ${index + 1}`,
            press,
          }),
          figuresOf: ({ index }) => [
            { iconUrl, value: String((40 - index) * 125), label: "what it counts", strong: shape.heads !== undefined },
            ...(shape.heads ? [{ value: String(40 - index), label: "what it counts", tint: "ink" as const }] : []),
          ],
          visibleRows: 4,
        }),
      ],
      { width },
    ),
  );

export const listRowSamples: PartSamples = ({ kit, iconUrl, pictureUrl, width, hold }) => {
  const [chosen, choose] = hold("row", true);
  return [
    column(
      [
        kit.listRow({ key: "read", title: "A row to read", end: [kit.chip("Chip", { iconUrl })] }),
        kit.listRow({ key: "opens", pictureUrl, title: "A row that opens", detail: "Its detail", press }),
        kit.listRow({
          key: "wraps",
          pictureUrl,
          title: "A row that says it all",
          detail: "Its detail is a whole sentence, and folds onto as many lines as it needs",
          wraps: true,
        }),
        kit.listRow({
          key: "chosen",
          title: "A row to choose",
          detail: "Its detail",
          chosen,
          press: () => choose(!chosen),
        }),
        kit.listRow({
          key: "bare",
          bare: true,
          pictureUrl,
          title: "A row without ground",
          detail: "Its detail",
          press,
        }),
        kit.listRow({ key: "own", title: "Your own row", own: true }),
        kit.listRow({ key: "refused", pictureUrl, title: "Out of reach", detail: "Why", disabled: true, press }),
        kit.listRow({ key: "address", title: "An address", href: "#gallery" }),
        kit.listRow({
          key: "steps",
          title: "A row with its steps",
          detail: "Two done of five",
          bar: { label: "2 of 5", value: 2.5, max: 5, segment: 1 },
        }),
        ...["12,000", "900"].map((value, _, column) =>
          kit.listRow({
            key: value,
            title: "An amount in a column",
            bar: { label: "1 of 2", value: 1, max: 2 },
            amount: { value, column },
          }),
        ),
        kit.listRow({ key: "event", time: "12:40", title: "What happened" }),
        kit.listRow({
          key: "controls",
          title: "With its own button",
          press,
          controls: [kit.button("Do it", press, { size: "small" })],
        }),
      ],
      { width, gap: 4 },
    ),
  ];
};
