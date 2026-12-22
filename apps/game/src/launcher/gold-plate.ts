import type { PlaceScreen } from "@/three/launcher/place";
import { plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, stack, text, type UiBox, type UiElement } from "@/three/ui/ui-node";

const PLATE = { phone: 262, desktop: 320, wide: 336, height: 72 };

interface GoldPlate {
  word: string;
  note?: string | null;
  press: () => void;
  href?: string;
  busy?: boolean;
  wide?: boolean;
}

const elementOf = ({ word, note, press, href, busy }: GoldPlate): UiElement => ({
  tag: href === undefined ? "button" : "a",
  href,
  label: [word, note].filter(Boolean).join(", "),
  voice: "click",
  ...(busy ? { attributes: { disabled: "", "aria-busy": "true" } } : { press }),
});

export const goldPlate = (options: GoldPlate, { phone }: PlaceScreen): UiBox => {
  const { word, note, wide } = options;
  return plate(
    stack(
      [
        column(
          [
            text(word.toUpperCase(), TYPE.title, TONE.ink, { lines: 1 }),
            note && text(note, TYPE.label, TONE.ink, { lines: 1 }),
          ],
          { align: "center" },
        ),
      ],
      {
        width: wide ? PLATE.wide : phone ? PLATE.phone : PLATE.desktop,
        height: PLATE.height,
        align: "center",
        justify: "center",
        element: elementOf(options),
      },
    ),
    { face: "gold" },
  );
};
