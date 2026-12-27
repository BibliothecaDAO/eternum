import { tintOf, type UiLook, type UiTint } from "../ui-look";
import { column, row, text, type UiBox, type UiChildren, type UiNode } from "../ui-node";

export const ruleOf = (look: UiLook) => {
  const rule = ({
    width,
    height,
    tint = "divider",
    word,
  }: { width?: number; height?: number; tint?: UiTint; word?: string } = {}): UiBox => {
    if (word !== undefined) {
      const side = (): UiBox => column([rule({ tint })], { grow: 1 });
      return row([side(), text(word, look.type.label, look.tone.muted), side()], { gap: 12, align: "center", width });
    }
    return column([], {
      width: width ?? (height === undefined ? undefined : 1),
      height: height ?? (width === undefined ? 1 : undefined),
      paint: { fill: tintOf(look, tint) },
    });
  };
  return rule;
};

export const ruledOf =
  (look: UiLook) =>
  (parts: UiChildren): UiNode[] =>
    parts.flatMap((each) => (each ? [ruleOf(look)(), each] : []));
