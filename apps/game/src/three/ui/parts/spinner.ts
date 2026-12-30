import { type UiColor, type UiNode, withAlpha } from "../ui-node";

export const spinner = (ink: UiColor, size: number): UiNode => ({
  kind: "ring",
  width: size,
  height: size,
  thickness: 2.5,
  share: 0.3,
  turns: true,
  color: ink,
  track: withAlpha(ink, 0.25),
});
