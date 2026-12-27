import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { letterSizeOf } from "@/three/ui/ui-type";
import { column, type UiBox, type UiColor } from "@/three/ui/ui-node";

interface LaidOutText {
  value: string;
  lines: readonly string[];
  size: number;
  color: UiColor;
}

const textsOf = ({ node, lines, children }: UiPlaced): LaidOutText[] =>
  node.kind === "text"
    ? [{ value: node.text, lines, size: letterSizeOf(node.style), color: node.color }]
    : children.flatMap(textsOf);

export const laidOutLines = (drawn: UiBox, width: number): LaidOutText[] => {
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return textsOf(layout.place(drawn, 0, 0, width, 400));
};
