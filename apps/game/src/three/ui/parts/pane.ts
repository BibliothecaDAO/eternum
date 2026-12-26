import { type UiLook, withPaneLetters } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiNode, withAlpha } from "../ui-node";
import { drawnUrl } from "./drawn";
import { sizeWithin } from "../ui-layout";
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
  detail?: string | readonly string[];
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
const CHEVRON = { open: "M5 14l6-6 6 6", shut: "M5 8l6 6 6-6" } as const;
const GAP = 10;
const SIDE = 6;
const FAINT = 0.5;
const FOLD_STRENGTH = 0.45;

export const paneOf = (look: UiLook) => {
  const { tone } = look;
  const letters = withPaneLetters(look);
  const signOf = (open: boolean): string =>
    drawnUrl(
      MARK,
      MARK,
      `<path d='${CHEVRON[open ? "open" : "shut"]}' fill='none' stroke='${look.skin.tone.gold}' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/>`,
    );

  const foldBody = (body: UiChildren): UiBox =>
    row(
      [column([], { width: 2, paint: { fill: tone.gold } }), column(body, { gap: 6, pad: [8, 14, 12, 14], grow: 1 })],
      { align: "stretch", paint: { fill: withAlpha(tone.well, FOLD_STRENGTH) } },
    );

  const paneLine = (options: PaneLineOptions): UiBox => {
    const { title, key = title, titleWidth, detail, lead, danger, faint, mark, end = [], fold, href } = options;
    const press = fold?.toggle ?? options.press;
    const isPressed = press !== undefined || href !== undefined;
    const details = typeof detail === "string" ? [detail] : (detail ?? []);
    const controls = row(end, { gap: GAP, align: "center" });
    const isWhole = titleWidth === undefined;
    const besideControls = isPressed && controls.children.length > 0;
    const named = row(
      [
        row([typeof lead === "string" ? image(lead, LEAD, { opacity: faint ? FAINT : 1 }) : lead], {
          width: Math.max(LEAD + 2, typeof lead === "string" ? 0 : (lead.width ?? 0)),
          height: LEAST_LINE,
          align: "center",
          justify: "center",
        }),
        column(
          [
            text(title, letters.title, danger ? tone.bad : faint ? tone.muted : tone.ink, { lines: 2 }),
            ...details.map((line) => text(line, letters.detail, tone.muted, { lines: 2 })),
          ],
          { width: titleWidth, grow: isWhole ? 1 : undefined, justify: "center" },
        ),
        mark,
        besideControls && row([], { width: sizeWithin(controls, Infinity).width }),
        fold && image(signOf(fold.open), MARK),
      ],
      {
        gap: GAP,
        align: "center",
        pad: [4, end.length > 0 && !besideControls ? 0 : SIDE, 4, SIDE],
        grow: isWhole ? 1 : undefined,
        hover: isPressed ? look.bare.hover : undefined,
        element: isPressed
          ? {
              tag: href === undefined ? "button" : "a",
              press,
              href,
              voice: "click",
              attributes: fold ? { "aria-expanded": String(fold.open) } : {},
            }
          : undefined,
      },
    );
    const line = besideControls
      ? stack([named, { ...controls, offset: [-SIDE - (fold ? MARK + GAP : 0), 0] }], {
          align: "center",
          justify: "end",
        })
      : row([named, ...end], { gap: GAP, align: "center", pad: [0, end.length > 0 ? SIDE : 0, 0, 0] });
    return column([line, fold?.open && foldBody(fold.body())], {
      key,
      element: { tag: "div", showWhen: fold?.open ? key : undefined, attributes: { "data-row": "" } },
    });
  };

  const paneGroup = (word: string, lines: UiChildren): UiBox | null => {
    const told = lines.filter((line): line is UiNode => Boolean(line));
    if (told.length === 0) return null;
    return column(
      [
        row([text(word, letters.head, tone.gold, { element: { tag: "h2" }, lines: 1 })], { pad: [0, SIDE, 0, SIDE] }),
        ...told.flatMap((line, index) => (index === 0 ? [line] : [ruleOf(look)(), line])),
      ],
      { key: word, element: { tag: "section", label: word } },
    );
  };

  return { paneLine, paneGroup };
};
