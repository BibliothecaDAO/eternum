import type { UiNode } from "@/three/ui/ui-node";

export const wordsDrawn = (node: UiNode): string[] => {
  if (node.kind === "text") return [node.text];
  return node.kind === "box" ? node.children.flatMap(wordsDrawn) : [];
};
