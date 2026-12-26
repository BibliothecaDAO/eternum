import { UiLayout, type UiPlaced } from "@/three/ui/ui-layout";
import { column, type UiBox } from "@/three/ui/ui-node";

interface LaidOutText {
  value: string;
  lines: readonly string[];
  size: number;
}

const textsOf = ({ node, lines, children }: UiPlaced): LaidOutText[] =>
  node.kind === "text" ? [{ value: node.text, lines, size: node.style.size }] : children.flatMap(textsOf);

export const laidOutLines = (drawn: UiBox, width: number): LaidOutText[] => {
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return textsOf(layout.place(drawn, 0, 0, width, 400));
};
