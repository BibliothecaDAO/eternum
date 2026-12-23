import { expect, it } from "vitest";

import { kitPiece } from "../constants/kit-pictures";
import { KIT_FACES } from "./ui-faces";
import { UiLayout } from "./ui-layout";
import { column } from "./ui-node";
import type { SurfaceName } from "./ui-skin";

const NEVER_CHOSEN = new Set(["sheet", "play", "danger", "own", "ally", "foe"]);
const FACES = Object.entries({ ...KIT_FACES.surface, ...KIT_FACES.disc });

it.each(FACES)("shows at a glance that %s is chosen, and that it is off", (name, { rest, chosen, off }) => {
  const seen = ({ rendered, fill, border, borderWidth }: typeof rest) => [rendered?.url, fill, border, borderWidth];
  if (!NEVER_CHOSEN.has(name)) expect(seen(chosen)).not.toEqual(seen(rest));
  expect([seen(off), off.letters]).not.toEqual([seen(rest), rest.letters]);
});

const pictureAt = (face: SurfaceName, height: number, state: "paint" | "hover" = "paint", width = 300) => {
  const { rest, hover } = KIT_FACES.surface[face];
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const placed = layout.place(column([], { paint: rest, hover }), 0, 0, width, height).node;
  if (placed.kind !== "box") throw new Error("A box was placed as something else");
  return placed[state]?.rendered?.url;
};

it("draws a line of words on the hexagon plate and anything taller on the block, pointed at or not", () => {
  const [plate, block] = [kitPiece("plate"), kitPiece("block")];
  expect([pictureAt("secondary", 40), pictureAt("secondary", 40, "hover")]).toEqual([plate.rest.url, plate.hover!.url]);
  expect([pictureAt("secondary", 90), pictureAt("secondary", 90, "hover")]).toEqual([block.rest.url, block.hover!.url]);
});

it("draws a line of a window on the tray and a short window on the bolted panel, as a tall one", () => {
  expect([pictureAt("sheet", 100), pictureAt("sheet", 140), pictureAt("sheet", 400)]).toEqual([
    kitPiece("tray").rest.url,
    kitPiece("panel").rest.url,
    kitPiece("panel").rest.url,
  ]);
});

it.each([
  ["play", "play"],
  ["placeLeft", "chevronleft"],
  ["placeRight", "chevronright"],
] as const)("draws %s on its narrow piece where its two ends would meet in a line", (face, piece) => {
  const { rest, hover } = kitPiece(piece);
  const meet = ((rest.ends[0] + rest.ends[1]) * 72) / rest.face.height;
  expect(rest.narrow!.url).not.toBe(rest.url);
  expect(pictureAt(face, 72, "paint", meet - 1)).toBe(rest.narrow!.url);
  expect(pictureAt(face, 72, "hover", meet - 1)).toBe(hover!.narrow!.url);
  expect(pictureAt(face, 72, "paint", meet + 1)).toBe(rest.url);
});
