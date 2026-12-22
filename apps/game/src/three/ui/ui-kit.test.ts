import { expect, it } from "vitest";

import { button, panel } from "./ui-kit";
import { APP_LOOK } from "./ui-look";

it("names a panel by its title, or by a label it does not draw, and lights the chosen one", () => {
  const drawn = [panel({ title: "Race", body: [] }), panel({ label: "Bane", chosen: true, body: [] })];
  expect(drawn.map(({ element, paint, children }) => [element!.label, paint, children.filter(Boolean).length])).toEqual(
    [
      ["Race", APP_LOOK.surface.card.rest, 3],
      ["Bane", APP_LOOK.surface.card.chosen, 1],
    ],
  );
});

it("stands a panel in another as an inset box, its edge in the colour of whose it is", () => {
  const { paint } = panel({ label: "Attacker", face: "well", tint: "good", body: [] });
  expect(paint).toEqual({ ...APP_LOOK.surface.well.rest, border: APP_LOOK.tone.good, borderWidth: 1 });
});

it("says more on a button than it draws", () => {
  const { element, children } = button("$9.99", () => {}, { spoken: "Buy the Seal, $9.99" });
  expect(element!.label).toBe("Buy the Seal, $9.99");
  expect(children.filter(Boolean)).toMatchObject([{ kind: "text", text: "$9.99" }]);
});

it("shows a button with nothing to do yet as waiting, one turned off as off, and leaves a link its way", () => {
  const states = [
    button("Pre-register", null),
    button("Equipped", null, { disabled: true }),
    button("Link wallet", null, { href: "/profile" }),
  ].map(({ element }) => ({
    tag: element!.tag,
    presses: element!.press !== undefined,
    off: element!.attributes?.disabled,
    waits: element!.attributes?.["aria-busy"],
  }));
  expect(states).toEqual([
    { tag: "button", presses: false, off: "", waits: "true" },
    { tag: "button", presses: false, off: "", waits: undefined },
    { tag: "a", presses: false, off: undefined, waits: undefined },
  ]);
});
