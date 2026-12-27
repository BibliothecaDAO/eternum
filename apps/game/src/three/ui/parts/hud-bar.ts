import type { UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import { textWidth } from "../ui-type";
import { type BadgeOptions, cornerBadgeOf } from "./badge";
import { barDivider } from "./bar-divider";
import { LIT_ICON, litPartOf } from "./lit-part";
import { plateOf } from "./plate";

interface PartState {
  key: string;
  chosen?: boolean;
  badge?: BadgeOptions;
  element?: UiElement;
}
interface DrawnPart extends PartState {
  inside: UiNode;
  width: number;
}
interface WordPart extends PartState {
  word: string;
  iconUrl?: string;
  arrowUrl?: string;
  width?: number;
}
interface BarOptions {
  height: number;
  element?: UiElement;
}

const EDGE_INSET = 8;
const BADGE_INSET = 14;
const UNDER_PICTURE = { icon: 32, letters: 14, line: 17, pad: 12, least: 0 };
const WORD_ALONE = { arrow: 11, letters: 16, line: 20, pad: 14, gap: 6, least: 108 };

export const hudBarOf = (look: UiLook) => {
  const plate = plateOf(look);
  const lit = litPartOf(look);
  const badge = cornerBadgeOf(look);

  const drawnPart = (part: DrawnPart | WordPart): DrawnPart => {
    if ("inside" in part) return part;
    const { word, iconUrl, arrowUrl, width, ...state } = part;
    const { letters, line, pad, least } = iconUrl === undefined ? WORD_ALONE : UNDER_PICTURE;
    const style = { ...look.type.labelStrong, size: letters, line };
    const label = text(word, style, look.tone.ink, { lines: 1 });
    const beside = arrowUrl === undefined ? 0 : WORD_ALONE.gap + WORD_ALONE.arrow;
    const content = Math.max(
      iconUrl === undefined ? 0 : UNDER_PICTURE.icon,
      Math.ceil(textWidth(word, style)) + beside,
    );
    const words = row([label, arrowUrl !== undefined && image(arrowUrl, WORD_ALONE.arrow)], {
      gap: WORD_ALONE.gap,
      align: "center",
    });
    const picture =
      iconUrl !== undefined && image(iconUrl, UNDER_PICTURE.icon, { bright: state.chosen ? LIT_ICON : 1 });
    return {
      ...state,
      width: width ?? Math.max(least, content + 2 * pad),
      inside: column([picture, words], { align: "center" }),
    };
  };

  const stoneBar = (parts: readonly (DrawnPart | WordPart)[], { height, element }: BarOptions): UiBox => {
    let width = 0;
    const lines: UiBox[] = [];
    const marks: UiBox[] = [];
    const cells = parts
      .map(drawnPart)
      .map(({ width: across, key, inside, chosen, element: button, badge: news }, index) => {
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

  return stoneBar;
};
