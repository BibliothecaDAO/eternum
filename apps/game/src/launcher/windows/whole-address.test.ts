import { expect, it } from "vitest";

import type { UiNode } from "@/three/ui/ui-node";

import { wholeAddress } from "./whole-address";

const textsOf = (node: UiNode, silent = false): { text: string; silent: boolean }[] => {
  if (node.kind === "text") return [{ text: node.text, silent }];
  return node.kind === "box" ? node.children.flatMap((child) => textsOf(child, silent || node.silent === true)) : [];
};

it.each([
  [
    "0x0213c67ed78bc280887234fe5ed5e77272465317978ae86c25a71531d9332a2d",
    "0x 0213 c67e d78b c280 8872 34fe 5ed5 e772 7246 5317 978a e86c 25a7 1531 d933 2a2d",
  ],
  ["0x213c67e", "0x 213 c67e"],
])("draws %s in fours that end on its last four, and says it without a gap", (address, groups) => {
  const texts = textsOf(wholeAddress(address));
  expect(texts.filter(({ silent }) => !silent).map(({ text }) => text)).toEqual([address]);
  expect(
    texts
      .filter(({ silent }) => silent)
      .map(({ text }) => text)
      .join(" "),
  ).toBe(groups);
});
