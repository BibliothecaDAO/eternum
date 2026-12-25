import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { kitPiece } from "../constants/kit-pictures";
import { hudLook } from "./hud-look";
import { KIT_FACES } from "./ui-faces";
import { UiLayout } from "./ui-layout";
import { APP_LOOKS } from "./ui-look";
import { column } from "./ui-node";
import type { SkinName, SurfaceName } from "./ui-skin";

const NEVER_CHOSEN = new Set(["placeBar", "sheet", "play", "danger", "own", "ally", "foe"]);
const SKINS: readonly SkinName[] = ["launcher", "match"];
const FACES = SKINS.flatMap((skin) =>
  Object.entries({ ...KIT_FACES[skin].surface, ...KIT_FACES[skin].disc }).map(
    ([name, face]) => [skin, name, face] as const,
  ),
);

const picturesIn = (value: unknown): string[] => {
  if (typeof value === "string") return value.startsWith("/images/kit/") ? [value] : [];
  return typeof value === "object" && value !== null ? Object.values(value).flatMap(picturesIn) : [];
};

it.each([
  ["launcher", "the launcher", APP_LOOKS.launcher],
  ["match", "the launcher's windows in a match", APP_LOOKS.match],
  ["match", "a match on a phone", hudLook("frontier", true)],
  ["match", "a match on a computer", hudLook("frontier", false)],
] as const)("dresses %s's look from its own pictures alone: %s", (skin, _, look) => {
  const strangers = nonEmpty(picturesIn(look)).filter((url) => !url.startsWith(`/images/kit/${skin}/`));
  expect(strangers).toEqual([]);
});

it.each(FACES)("shows at a glance that the %s's %s is chosen, and that it is off", (_, name, { rest, chosen, off }) => {
  const seen = ({ rendered, fill, border, borderWidth }: typeof rest) => [rendered?.url, fill, border, borderWidth];
  if (!NEVER_CHOSEN.has(name)) expect(seen(chosen)).not.toEqual(seen(rest));
  expect([seen(off), off.letters]).not.toEqual([seen(rest), rest.letters]);
});

const pictureAt = (
  face: SurfaceName,
  height: number,
  state: "paint" | "hover" = "paint",
  width = 300,
  skin: SkinName = "launcher",
) => {
  const { rest, hover } = KIT_FACES[skin].surface[face]!;
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  const placed = layout.place(column([], { paint: rest, hover }), 0, 0, width, height).node;
  if (placed.kind !== "box") throw new Error("A box was placed as something else");
  return placed[state]?.rendered?.url;
};

it("draws a line of words on the hexagon plate and anything taller on the block, pointed at or not", () => {
  const [plate, block] = [kitPiece("launcher", "plate"), kitPiece("launcher", "block")];
  expect([pictureAt("secondary", 40), pictureAt("secondary", 40, "hover")]).toEqual([plate.rest.url, plate.hover!.url]);
  expect([pictureAt("secondary", 90), pictureAt("secondary", 90, "hover")]).toEqual([block.rest.url, block.hover!.url]);
});

it("draws a line of a window on the tray and a short window on the bolted panel, as a tall one", () => {
  expect([pictureAt("sheet", 100), pictureAt("sheet", 140), pictureAt("sheet", 400)]).toEqual([
    kitPiece("launcher", "tray").rest.url,
    kitPiece("launcher", "panel").rest.url,
    kitPiece("launcher", "panel").rest.url,
  ]);
});

it.each([
  ["launcher", "play", "play"],
  ["match", "placeLeft", "chevronleft"],
  ["match", "placeRight", "chevronright"],
] as const)("draws the %s's %s on its narrow piece where its two ends would meet in a line", (skin, face, piece) => {
  const { rest, hover } = kitPiece(skin, piece);
  const meet = ((rest.ends[0] + rest.ends[1]) * 72) / rest.face.height;
  expect(rest.narrow!.url).not.toBe(rest.url);
  expect(pictureAt(face, 72, "paint", meet - 1, skin)).toBe(rest.narrow!.url);
  expect(pictureAt(face, 72, "hover", meet - 1, skin)).toBe(hover!.narrow!.url);
  expect(pictureAt(face, 72, "paint", meet + 1, skin)).toBe(rest.url);
});

it("lays the bar of places in one long stone, cut for a phone where it is low", () => {
  expect([pictureAt("placeBar", 84), pictureAt("placeBar", 72)]).toEqual([
    kitPiece("launcher", "bar").rest.url,
    kitPiece("launcher", "barphone").rest.url,
  ]);
});
