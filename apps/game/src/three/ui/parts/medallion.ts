import type { UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox } from "../ui-node";
import { overSceneOf } from "./over-scene";
import { plateOf } from "./plate";

interface MedallionOptions {
  key: string;
  iconUrl: string;
  name: string;
  size: number;
  width: number;
  chosen: boolean;
  label?: string;
  badgeUrl?: string;
  count?: { iconUrl: string; word: string };
  press?: () => void;
}

const PICTURE = 0.62;
const BADGE = { size: 0.46, right: 0.64, up: 0.1 };
const COUNT_ICON = 14;

export const medallionOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);
  const { outlined } = overSceneOf(look);

  const disc = (url: string, across: number, chosen = false): UiBox =>
    plate(
      stack([image(url, across * PICTURE)], { width: across, height: across, align: "center", justify: "center" }),
      { face: "round", chosen },
    );

  return ({ key, iconUrl, name, size, width, chosen, label = name, badgeUrl, count, press }: MedallionOptions): UiBox =>
    column(
      [
        stack(
          [
            disc(iconUrl, size, chosen),
            badgeUrl !== undefined &&
              stack([disc(badgeUrl, size * BADGE.size)], { offset: [size * BADGE.right, -size * BADGE.up] }),
          ],
          { width: size, height: size },
        ),
        text(name, outlined(type.tab), tone.ink, { lines: 1 }),
        count &&
          row([image(count.iconUrl, COUNT_ICON), text(count.word, outlined(type.label), tone.ink, { lines: 1 })], {
            gap: 4,
            align: "center",
          }),
      ],
      {
        key,
        width,
        gap: 4,
        align: "center",
        element: {
          tag: "button",
          label,
          voice: "click",
          press,
          attributes: { "aria-pressed": String(chosen), ...(!press && { disabled: "" }) },
        },
      },
    );
};
