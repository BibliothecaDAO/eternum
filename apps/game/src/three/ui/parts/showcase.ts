import type { UiMistTint } from "../ui-mist-look";
import { image, stack, type UiBox } from "../ui-node";

const ROOM = 1.5;
const CORNER = 8;

export interface ShowcaseOptions extends Pick<UiBox, "key"> {
  iconUrl: string;
  size: number;
  tint: UiMistTint;
}

export const showcase = ({ key, iconUrl, size, tint }: ShowcaseOptions): UiBox => {
  const side = Math.round(size * ROOM);
  return stack([image(iconUrl, size)], {
    key,
    width: side,
    height: side,
    align: "center",
    justify: "center",
    paint: { radius: CORNER, mist: { tint, on: "flare" } },
  });
};
