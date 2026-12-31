import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { column, image, row, text, type UiBox, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning } from "@/ui/design-system/icon-meaning";

interface CompareRow {
  icon: IconMeaning;
  word: string;
  line?: string;
  now: string;
  next?: string;
  grows: boolean;
}

interface Compare {
  lead?: UiNode;
  now?: UiNode;
  next?: UiNode;
  rows: readonly CompareRow[];
}

const FIGURE = 64;
const ARROW = 14;
const ICON = 20;

export const compareTable = ({ lead, now, next, rows }: Compare, look: HudLook): UiBox =>
  column(
    [
      now && acrossRow(lead, now, next && { arrow: undefined, figure: next }, { "data-compare-head": "" }),
      ...rows.flatMap((each, index) => [
        (now !== undefined || index > 0) && kitOf(look).rule(),
        compareRow(each, next !== undefined || each.next !== undefined, look),
      ]),
    ],
    { gap: 6, element: { tag: "div", attributes: { "data-compare": "" } } },
  );

const compareRow = ({ icon, word, line, now, next, grows }: CompareRow, compares: boolean, look: HudLook): UiBox => {
  const { type, tone } = look;
  const figure = (value: string, color: UiColor): UiNode => text(value, type.strong, color, { lines: 1 });
  const named = row(
    [
      image(courtIcon(icon), ICON),
      column(
        [
          text(word, type.body, tone.ink, { element: { tag: "span", attributes: { "data-compare-word": "" } } }),
          line !== undefined &&
            text(line, type.label, tone.muted, { element: { tag: "span", attributes: { "data-line": "" } } }),
        ],
        { grow: 1 },
      ),
    ],
    { gap: 6, align: "center", grow: 1 },
  );
  const then = compares
    ? { arrow: figure("→", tone.muted), figure: figure(next ?? now, grows ? tone.good : tone.muted) }
    : undefined;
  return acrossRow(named, figure(now, tone.ink), then, { "data-compare-row": "" });
};

const acrossRow = (
  lead: UiNode | undefined,
  now: UiNode,
  then: { arrow: UiNode | undefined; figure: UiNode } | undefined,
  attributes: Readonly<Record<string, string>>,
): UiBox =>
  row(
    [
      row([lead], { grow: 1, align: "center" }),
      figureCell(now),
      then && row([then.arrow], { width: ARROW, justify: "center" }),
      then && figureCell(then.figure),
    ],
    { gap: 6, align: "center", pad: [0, 4, 0, 4], element: { tag: "div", attributes } },
  );

const figureCell = (figure: UiNode): UiBox =>
  row([figure], {
    width: FIGURE,
    justify: "center",
    element: { tag: "span", attributes: { "data-compare-figure": "" } },
  });
