import type { UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import { textWidth } from "../ui-type";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { barDivider } from "./bar-divider";
import { LIT_ICON, litPartOf } from "./lit-part";
import { plateOf } from "./plate";

interface BarPart {
  key: string;
  width: number;
  inside: UiNode;
  chosen?: boolean;
  badge?: BadgeOptions;
  element?: UiElement;
}

interface WordPart extends Omit<BarPart, "inside" | "width"> {
  word: string;
  iconUrl: string;
  width?: number;
  faint?: boolean;
  mark?: UiNode;
}
interface BarOptions {
  height: number;
  element?: UiElement;
}

const EDGE_INSET = 8;
const BADGE_INSET = 14;
const STACKED = { icon: 32, letters: 14, pad: 12 };
const BESIDE = { icon: 30, letters: 16, pad: 16, gap: 6 };

export const hudBarOf = (look: UiLook) => {
  const plate = plateOf(look);
  const lit = litPartOf(look);
  const badge = cornerBadgeOf(look);

  const stoneBar = (parts: readonly BarPart[], { height, element }: BarOptions): UiBox => {
    let width = 0;
    const lines: UiBox[] = [];
    const marks: UiBox[] = [];
    const cells = parts.map(({ width: across, key, inside, chosen, element: button, badge: news }, index) => {
      const start = width;
      width += across;
      const last = index === parts.length - 1;
      if (index) lines.push(barDivider(look.tone.gold, start, height / 2, height / 2 - EDGE_INSET));
      if (news)
        marks.push({
          ...badge(news, { right: last ? width : width - BADGE_INSET, stands: last ? "alone" : "joined" }),
          key: "badge-" + key,
        });
      const box = stack([inside], {
        key,
        width: across,
        height,
        align: "center",
        justify: "center",
        offset: [start, 0],
        hover: button?.press && !chosen ? look.bare.hover : undefined,
        element: button,
      });
      if (!chosen) return box;
      const cut = index === 0 ? (last ? "alone" : "left") : last ? "right" : undefined;
      return lit(box, cut);
    });
    const base = plate(stack([], { key: "rail", width, height }), { face: "panel" });
    return stack([base, ...cells, ...lines, ...marks], { width, height, element });
  };

  const wordPart = ({ word, iconUrl, width, chosen, faint, mark, ...part }: WordPart, stacked: boolean): BarPart => {
    const { icon, letters, pad } = stacked ? STACKED : BESIDE;
    const style = { ...look.type.labelStrong, size: letters, line: letters + (stacked ? 3 : 4) };
    const label = text(word, style, look.tone.ink, { lines: 1 });
    const art = image(iconUrl, icon, { bright: chosen ? LIT_ICON : 1, opacity: faint ? 0.6 : 1 });
    const span = Math.ceil(textWidth(word, style));
    const across = width ?? 2 * pad + (stacked ? Math.max(icon, span) : icon + BESIDE.gap + span);
    const seat = { width: across, align: "center", justify: "center" } as const;
    const inside = stacked
      ? column([stack([art, mark], { width: icon, height: icon }), label], seat)
      : row([art, label, mark], { ...seat, gap: BESIDE.gap });
    return { ...part, chosen, width: across, inside };
  };
  return {
    stoneBar,
    stackedPart: (part: WordPart) => wordPart(part, true),
    besidePart: (part: WordPart) => wordPart(part, false),
  };
};
