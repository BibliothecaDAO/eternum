import { type UiLook, withPaneLetters } from "../ui-look";
import { column, image, row, text, type UiBox, type UiChildren, type UiNode, withAlpha } from "../ui-node";
import { drawnUrl } from "./drawn";
import { ruleOf } from "./rule";

interface PaneFold {
  open: boolean;
  toggle: () => void;
  body: () => UiChildren;
}

interface PaneLineOptions {
  key?: string;
  lead: string | UiNode;
  title: string;
  titleWidth?: number;
  detail?: string;
  danger?: boolean;
  faint?: boolean;
  mark?: UiNode;
  end?: UiChildren;
  fold?: PaneFold;
  press?: () => void;
  href?: string;
}

const LEAD = 26;
const LEAST_LINE = 36;
const MARK = 22;
const MARK_LINES = { open: "M4 11h14", shut: "M4 11h14M11 4v14" } as const;
const FAINT = 0.5;
const FOLD_STRENGTH = 0.45;

export const paneOf = (look: UiLook) => {
  const { tone } = look;
  const letters = withPaneLetters(look);
  const signOf = (open: boolean): string =>
    drawnUrl(
      MARK,
      MARK,
      `<path d='${MARK_LINES[open ? "open" : "shut"]}' fill='none' stroke='${look.skin.tone.gold}' stroke-width='2.5'/>`,
    );

  const foldMark = ({ open, toggle }: PaneFold): UiBox =>
    row([image(signOf(open), MARK)], {
      height: LEAST_LINE,
      align: "center",
      element: { tag: "span", press: toggle, attributes: { "aria-hidden": "true" } },
    });

  const foldBody = (body: UiChildren): UiBox =>
    row(
      [column([], { width: 2, paint: { fill: tone.gold } }), column(body, { gap: 6, pad: [8, 14, 12, 14], grow: 1 })],
      { align: "stretch", paint: { fill: withAlpha(tone.well, FOLD_STRENGTH) } },
    );

  const paneLine = (options: PaneLineOptions): UiBox => {
    const { title, key = title, titleWidth, detail, lead, danger, faint, mark, end = [], fold, href } = options;
    const press = fold?.toggle ?? options.press;
    const named = row(
      [
        row([typeof lead === "string" ? image(lead, LEAD, { opacity: faint ? FAINT : 1 }) : lead], {
          width: LEAD + 2,
          height: LEAST_LINE,
          align: "center",
          justify: "center",
        }),
        column(
          [
            text(title, letters.title, danger ? tone.bad : faint ? tone.muted : tone.ink, { lines: 2 }),
            detail && text(detail, letters.detail, tone.muted, { lines: 2 }),
          ],
          { width: titleWidth, grow: titleWidth === undefined ? 1 : undefined, justify: "center" },
        ),
        mark,
      ],
      {
        gap: 10,
        align: "center",
        pad: [4, 0, 4, 0],
        grow: titleWidth === undefined ? 1 : undefined,
        element: (press ?? href) && {
          tag: href === undefined ? "button" : "a",
          press,
          href,
          voice: "click",
          attributes: fold ? { "aria-expanded": String(fold.open) } : {},
        },
      },
    );
    return column(
      [row([named, ...end, fold && foldMark(fold)], { gap: 12, align: "center" }), fold?.open && foldBody(fold.body())],
      {
        key,
        element: { tag: "div", showWhen: fold?.open ? key : undefined, attributes: { "data-row": "" } },
      },
    );
  };

  const paneGroup = (word: string, lines: UiChildren): UiBox =>
    column(
      [
        text(word, letters.head, tone.gold, { element: { tag: "h2" }, lines: 1 }),
        ...lines
          .filter((line): line is UiNode => Boolean(line))
          .flatMap((line, index) => (index === 0 ? [line] : [ruleOf(look)(), line])),
      ],
      { key: word, element: { tag: "section", label: word } },
    );

  return { paneLine, paneGroup };
};
