import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { kitPiece } from "../constants/kit-pictures";
import { hudLook } from "./hud-look";
import { KIT_FACES } from "./ui-faces";
import { UiLayout } from "./ui-layout";
import { APP_LOOKS } from "./ui-look";
import { column } from "./ui-node";
import type { SkinName, SurfaceName } from "./ui-skin";

const NEVER_CHOSEN = new Set([
  "sheet",
  "play",
  "danger",
  "own",
  "ally",
  "foe",
  "mark",
  "news",
  "pane",
  "sheer",
  "send",
]);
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
  ["the launcher's windows in a match", APP_LOOKS.match],
  ["a match on a phone", hudLook("frontier", true)],
  ["a match on a computer", hudLook("frontier", false)],
] as const)("dresses %s from the match's own pictures alone", (_, look) => {
  const strangers = nonEmpty(picturesIn(look)).filter((url) => !url.startsWith("/images/kit/match/"));
  expect(strangers).toEqual([]);
});

it("draws every piece of the launcher as a tile, and wears no picture there", () => {
  const drawn = nonEmpty(FACES.filter(([skin]) => skin === "launcher")).flatMap(
    ([, , { rest }]) => rest.rendered ?? [],
  );
  expect(nonEmpty(drawn).filter(({ tile }) => !tile)).toEqual([]);
  expect(picturesIn(APP_LOOKS.launcher)).toEqual([]);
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
  skin: SkinName = "match",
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
  const [plate, block] = [kitPiece("match", "plate"), kitPiece("match", "block")];
  expect([pictureAt("secondary", 40), pictureAt("secondary", 40, "hover")]).toEqual([plate.rest.url, plate.hover!.url]);
  expect([pictureAt("secondary", 90), pictureAt("secondary", 90, "hover")]).toEqual([block.rest.url, block.hover!.url]);
});

it("draws a line of a window on the tray and a short window on the bolted panel, as a tall one", () => {
  expect([pictureAt("sheet", 100), pictureAt("sheet", 140), pictureAt("sheet", 400)]).toEqual([
    kitPiece("match", "tray").rest.url,
    kitPiece("match", "panel").rest.url,
    kitPiece("match", "panel").rest.url,
  ]);
});

it.each([
  ["match", "play", "play"],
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
