import type { UiPlaced } from "@/three/ui/ui-layout";
import type { UiNode } from "@/three/ui/ui-node";
import type { CardSize } from "@/utils/card-image";
import { lateLoads } from "@/utils/late-loads";

export interface TextFault {
  text: string;
  fault: string;
}

interface TextBox {
  text: string;
  lines: readonly string[];
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const TOLERANCE_PX = 1;

export async function cardTextFaults(card: UiNode, size: CardSize): Promise<TextFault[]> {
  const { placeStill } = await lateLoads.load(() => import("@/three/ui/ui-picture"));
  const boxes = textBoxes(await placeStill(card, size));
  return [
    ...boxes.filter(isCutShort).map(cutShort),
    ...boxes.filter((box) => isOutside(box, size)).map(outside),
    ...overlaps(boxes),
  ];
}

const textBoxes = ({ node, x, y, width, height, lines, children }: UiPlaced): TextBox[] =>
  node.kind === "text"
    ? [{ text: node.text, lines, left: x, top: y, right: x + width, bottom: y + height }]
    : children.flatMap(textBoxes);

const isCutShort = ({ text, lines }: TextBox): boolean => lines.join(" ") !== text;
const cutShort = ({ text, lines }: TextBox): TextFault => ({ text, fault: `cut short to "${lines.join(" ")}"` });

const isOutside = ({ left, top, right, bottom }: TextBox, { width, height }: CardSize): boolean =>
  left < 0 || top < 0 || right > width || bottom > height;
const outside = ({ text }: TextBox): TextFault => ({ text, fault: "drawn past the card's edge" });

const overlaps = (boxes: TextBox[]): TextFault[] =>
  boxes.flatMap((first, index) =>
    boxes
      .slice(index + 1)
      .filter((second) => intersect(first, second))
      .map((second) => ({ text: first.text, fault: `drawn over "${second.text}"` })),
  );

const intersect = (a: TextBox, b: TextBox): boolean =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > TOLERANCE_PX &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > TOLERANCE_PX;
