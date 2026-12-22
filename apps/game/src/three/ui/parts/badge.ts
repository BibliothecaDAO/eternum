import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, image, row, text, type UiBox, type UiNode } from "../ui-node";
import { textWidth } from "../ui-type";

export interface BadgeOptions {
  word?: string;
  iconUrl?: string;
  label?: string;
  tint?: UiTint;
  face?: "filled" | "outlined";
  size?: "regular" | "large";
}

const SIZES = {
  regular: { height: 16, sidePad: 4, iconSize: 12 },
  large: { height: 24, sidePad: 8, iconSize: 16 },
} as const;
const DOT = 10;
const GAP = 3;
const RIM_WIDTH = 1.5;

export const badgeOf =
  (look: UiLook) =>
  ({ word, iconUrl, label, tint, face = "filled", size = "regular" }: BadgeOptions): UiBox => {
    const { tone, type } = look;
    const { count } = look;
    const color = tintOf(look, tint ?? "gold");
    const filled = face === "filled";
    const counts = tint === undefined;
    const ground = counts
      ? { fill: count.fill, fillTo: count.fillTo, border: count.rim, borderWidth: RIM_WIDTH }
      : { fill: color, border: color, borderWidth: 1 };
    const said = {
      silent: label === undefined,
      element: label === undefined ? undefined : ({ tag: "span", label, attributes: { role: "img" } } as const),
    };

    if (word === undefined && iconUrl === undefined)
      return column([], {
        width: DOT,
        height: DOT,
        paint: { ...ground, radius: DOT / 2 },
        ...said,
      });

    const { height, sidePad, iconSize } = SIZES[size];
    const style = size === "large" ? type.labelStrong : type.badge;
    const inside: UiNode[] = [
      ...(iconUrl === undefined ? [] : [image(iconUrl, iconSize)]),
      ...(word === undefined ? [] : [text(word, style, filled ? (counts ? count.ink : tone.dark) : color)]),
    ];

    const content =
      (iconUrl === undefined ? 0 : iconSize) +
      (word === undefined ? 0 : textWidth(word, style)) +
      (inside.length > 1 ? GAP : 0);
    return row(inside, {
      width: word === undefined ? height : Math.max(height, Math.ceil(content + 2 * sidePad)),
      height,
      gap: GAP,
      align: "center",
      justify: "center",
      paint: { ...(filled ? ground : { fill: tone.raised, border: color, borderWidth: 1 }), radius: height / 2 },
      ...said,
    });
  };
