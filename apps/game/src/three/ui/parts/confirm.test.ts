import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import type { UiBox, UiNode } from "../ui-node";

const kit = kitOf(hudLook("frontier", false));
const plated = (node: UiNode): UiBox[] =>
  node.kind === "box" ? [...(node.paint?.rendered ? [node] : []), ...node.children.flatMap(plated)] : [];

it("asks straight in the sheet it stands in: no plate of its own, only its two buttons have one", () => {
  for (const kind of ["danger", "primary"] as const) {
    const question = kit.confirm({
      title: "Do it?",
      lines: ["It is lost."],
      verb: "Do",
      keepWord: "Keep",
      kind,
      keep: () => {},
      act: () => {},
    });
    expect(plated(question).map(({ element }) => element?.tag)).toEqual(["button", "button"]);
  }
});
