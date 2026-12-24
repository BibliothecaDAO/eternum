import { panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";

const HEAD = {
  phone: { height: 28, side: 16 },
  desktop: { height: 34, side: 16 },
} as const;

export const shelfHead = (
  { key, title }: { key: string; title: string },
  width: number,
  { phone }: { phone: boolean },
): UiBox => {
  const { height, side } = HEAD[phone ? "phone" : "desktop"];
  const letters = phone ? TYPE.placeLeast : TYPE.placeFar;
  const said = text(title, letters, TONE.ink, { lines: 1, element: { tag: "h2" } });
  return panel({
    key,
    face: "well",
    width,
    height,
    body: [row([said], { width, height, pad: [0, side, 0, side], align: "center" })],
  });
};
