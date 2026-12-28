import type { HudLook } from "@/three/ui/hud-look";
import { image, row, text, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { PlaceTastes, Taste } from "./place-gain";

const MARK = 16;
const NEIGHBOUR = 22;

export const tastesRow = ({ likes, dislikes }: PlaceTastes, look: HudLook): UiBox =>
  row(
    [
      likes.length > 0 && tasteGroup("likes", "health", likes, look),
      dislikes.length > 0 && tasteGroup("dislikes", "close", dislikes, look),
    ],
    { gap: 12, align: "center" },
  );

const tasteGroup = (
  taste: "likes" | "dislikes",
  mark: IconMeaning,
  neighbours: readonly Taste[],
  { type, tone }: HudLook,
): UiBox => {
  const said = words.places[taste](neighbours.map(({ name }) => name));
  return row(
    [
      image(iconUrl(mark), MARK),
      ...neighbours.map(({ name, icon }) =>
        icon ? image(iconUrl(icon), NEIGHBOUR) : text(name, type.label, tone.ink, { lines: 1 }),
      ),
    ],
    {
      gap: 4,
      align: "center",
      element: { tag: "span", label: said, tip: said, attributes: { role: "img", "data-place-taste": taste } },
    },
  );
};
