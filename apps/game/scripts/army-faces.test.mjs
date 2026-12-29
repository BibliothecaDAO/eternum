import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";
import { ARMY_FACES, armyFaceMeaning, armyFaceName } from "../src/ui/design-system/army-face";
import { hudPortraitUrl, iconUrl } from "../src/ui/design-system/icon-meaning";
import { TROOP_SKINS, TROOP_TYPES } from "@bibliothecadao/types";
import { ARMY_FACE_LIGHT, armyFaceRecipe } from "../src/ui/features/debug/kit-lab/army-face-recipe";
import { armyFaceDrawnFrom, pictureSha256 } from "./army-face-hash.mjs";

const game = resolve(fileURLToPath(new URL("..", import.meta.url)));
const manifest = JSON.parse(readFileSync(resolve(game, "asset-sources/army-faces.json"), "utf8"));
const PICTURE_BUDGET_BYTES = 40_000;

it("draws a face for every army a player can lead and no other", () => {
  const names = ARMY_FACES.map(armyFaceName).sort();
  expect(Object.keys(manifest).sort()).toEqual(names);
  expect(readdirSync(resolve(game, "public/images/armies")).sort()).toEqual(names.map((name) => `${name}.webp`));
});

it("draws every troop skin", () => {
  const worn = new Set(ARMY_FACES.map(({ skin }) => skin?.paint));
  for (const { paint } of nonEmpty(TROOP_SKINS)) expect(worn, paint).toContain(paint);
});

it("ships each face as it was drawn: the model, the paint, the colour, the emblem, the pose and the light", () => {
  for (const face of nonEmpty(ARMY_FACES)) {
    const { dye, files, drawnFrom, imageSha256 } = manifest[armyFaceName(face)];
    const file = resolve(game, `public${iconUrl(armyFaceMeaning(face))}`);
    const recipe = armyFaceRecipe(face);
    expect({ dye, files }, `${file} is drawn from another recipe`).toEqual({ dye: recipe.dye, files: recipe.files });
    expect(armyFaceDrawnFrom(recipe, ARMY_FACE_LIGHT, game), `${file} is older than what it shows`).toBe(drawnFrom);
    expect(pictureSha256(file), file).toBe(imageSha256);
    expect(statSync(file).size, file).toBeLessThan(PICTURE_BUDGET_BYTES);
  }
});

it("ships the registered portraits for every troop and the golem", () => {
  const portraits = JSON.parse(readFileSync(resolve(game, "asset-sources/hud-portraits.json"), "utf8"));
  const files = [...TROOP_TYPES, "golem"].map((troop) => resolve(game, `public${hudPortraitUrl(troop)}`));
  expect(files.map((file) => basename(file)).sort()).toEqual(Object.keys(portraits).sort());
  for (const file of nonEmpty(files)) expect(pictureSha256(file), file).toBe(portraits[basename(file)].imageSha256);
});
