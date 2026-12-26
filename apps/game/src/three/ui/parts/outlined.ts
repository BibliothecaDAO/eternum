import type { UiLook } from "../ui-look";
import type { UiTextStyle } from "../ui-node";

export type TitleTint = keyof UiLook["title"];

export const outlinedIn =
  ({ title }: UiLook) =>
  (style: UiTextStyle, tint: TitleTint = "gold"): UiTextStyle => {
    const color = title[tint].edge;
    return {
      ...style,
      glow: [
        { color, radius: 2 },
        { color, radius: 5, y: 2 },
      ],
    };
  };
