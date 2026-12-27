import { type UiLook, withPaneLetters } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiChildren, type UiElement, type UiNode } from "../ui-node";
import { CHEVRON_SIDE, chevronOf } from "./chevron";
import { sizeWithin } from "../ui-layout";
import { foldOf } from "./fold";
import { ruleOf } from "./rule";

interface PaneFold {
  open: boolean;
  toggle: () => void;
  body: () => UiChildren;
}

interface PaneLineWords {
  key?: string;
  title: string;
  faint?: boolean;
  mark?: UiNode;
}

interface PaneLineOptions extends PaneLineWords {
  lead: string | UiNode;
  titleWidth?: number;
  detail?: string | readonly string[];
  danger?: boolean;
  end?: UiChildren;
  fold?: PaneFold;
  press?: () => void;
  href?: string;
}

interface PicturedLineOptions extends PaneLineWords {
  pictured: { url: string; width: number; phone: boolean };
  detail: string;
  foot: UiChildren;
  fold: PaneFold;
  attributes?: UiElement["attributes"];
}

interface PaneGroupOptions {
  end?: UiNode;
  maxHeight?: number;
}

export const PANE_LEAD = 26;
const LEAST_LINE = 36;
const GAP = 10;
const SIDE = 6;
const FAINT = 0.5;
const PICTURED = {
  phone: { height: 112, picture: 76, gap: 10, side: 0, title: { size: 16, line: 20 }, detail: { size: 13, line: 16 } },
  desktop: {
    height: 122,
    picture: 108,
    gap: 14,
    side: SIDE,
    title: { size: 18, line: 23 },
    detail: { size: 14, line: 18 },
  },
} as const;
const PICTURED_EDGE = 6;
const PICTURED_FOOT = 8;
const PICTURED_FAINT = 0.6;

export const paneOf = (look: UiLook) => {
  const { tone } = look;
  const letters = withPaneLetters(look);
  const chevron = chevronOf(look);
  const { foldBody } = foldOf(look);
  const signOf = ({ open }: PaneFold) => chevron(open ? "up" : "down");

  const overItsFold = (key: string, line: UiBox, fold?: PaneFold): UiBox =>
    column([line, fold?.open && foldBody(fold.body())], {
      key,
      element: { tag: "div", showWhen: fold?.open ? key : undefined, attributes: { "data-row": "" } },
    });

  const picturedLine = (options: PicturedLineOptions): UiBox => {
    const { title, key = title, detail, faint, mark, foot, fold, attributes, pictured } = options;
    const { url, width, phone } = pictured;
    const { height, picture, gap, side, ...sizes } = PICTURED[phone ? "phone" : "desktop"];
    const named = row(
      [
        text(title, { ...letters.title, ...sizes.title }, tone.ink, { lines: 1, shrink: true }),
        mark,
        row([], { grow: 1 }),
        signOf(fold),
      ],
      { gap: 8, align: "center" },
    );
    const told = text(detail, { ...letters.detail, ...sizes.detail }, tone.muted, { lines: 2 });
    const line = row(
      [
        image(url, picture, { opacity: faint ? PICTURED_FAINT : 1 }),
        column([named, told, row([], { grow: 1 })], { grow: 1, gap: 2, height: height - 2 * PICTURED_EDGE }),
      ],
      {
        width,
        height,
        gap,
        align: "center",
        pad: [PICTURED_EDGE, side, PICTURED_EDGE, side],
        hover: look.bare.hover,
        element: {
          tag: "button",
          label: `${title}. ${detail}`,
          press: fold.toggle,
          voice: "click",
          attributes: { "aria-expanded": String(fold.open), ...attributes },
        },
      },
    );
    const standing = row(foot, { gap: GAP, align: "center" });
    const down = height - PICTURED_FOOT - sizeWithin(standing, Infinity).height;
    return overItsFold(
      key,
      stack([line, { ...standing, offset: [side + picture + gap, down] }], { width, height }),
      fold,
    );
  };

  const paneLine = (options: PaneLineOptions | PicturedLineOptions): UiBox =>
    "pictured" in options ? picturedLine(options) : plainLine(options);

  const plainLine = (options: PaneLineOptions): UiBox => {
    const { title, key = title, titleWidth, detail, lead, danger, faint, mark, end = [], fold, href } = options;
    const press = fold?.toggle ?? options.press;
    const isPressed = press !== undefined || href !== undefined;
    const details = typeof detail === "string" ? [detail] : (detail ?? []);
    const controls = row(end, { gap: GAP, align: "center" });
    const isWhole = titleWidth === undefined;
    const besideControls = isPressed && controls.children.length > 0;
    const named = row(
      [
        row([typeof lead === "string" ? image(lead, PANE_LEAD, { opacity: faint ? FAINT : 1 }) : lead], {
          width: Math.max(PANE_LEAD + 2, typeof lead === "string" ? 0 : (lead.width ?? 0)),
          height: LEAST_LINE,
          align: "center",
          justify: "center",
        }),
        column(
          [
            text(title, letters.title, danger ? tone.bad : faint ? tone.muted : tone.ink, { lines: 2 }),
            ...details.map((line) => text(line, letters.detail, tone.muted, { lines: 3 })),
          ],
          { width: titleWidth, grow: isWhole ? 1 : undefined, justify: "center" },
        ),
        mark,
        besideControls && row([], { width: sizeWithin(controls, Infinity).width }),
        fold && signOf(fold),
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
      ? stack([named, { ...controls, offset: [-SIDE - (fold ? CHEVRON_SIDE + GAP : 0), 0] }], {
          align: "center",
          justify: "end",
        })
      : row([named, ...end], { gap: GAP, align: "center", pad: [0, end.length > 0 ? SIDE : 0, 0, 0] });
    return overItsFold(key, line, fold);
  };

  const paneGroup = (word: string, lines: UiChildren, { end, maxHeight }: PaneGroupOptions = {}): UiBox | null => {
    const told = lines.filter((line): line is UiNode => Boolean(line));
    if (told.length === 0) return null;
    const ruled = told.flatMap((line, index) => (index === 0 ? [line] : [ruleOf(look)(), line]));
    return column(
      [
        row([text(word, letters.head, tone.gold, { element: { tag: "h2" }, lines: 1 }), end], {
          pad: [0, SIDE, end ? 6 : 0, SIDE],
          align: "center",
          justify: "between",
        }),
        ...(maxHeight === undefined ? ruled : [column(ruled, { key: "lines", scroll: {} })]),
      ],
      { key: word, maxHeight, element: { tag: "section", label: word } },
    );
  };

  return { paneLine, paneGroup };
};
