import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";
import { ARMY_FACES, armyFaceMeaning, armyFaceName } from "../src/ui/design-system/army-face";
import { iconUrl } from "../src/ui/design-system/icon-meaning";
import { TROOP_SKINS } from "@bibliothecadao/types";
import { armyFaceSourcesSha256 } from "./army-face-hash.mjs";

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

it("ships each face as it was drawn from the model the map shows", () => {
  for (const face of nonEmpty(ARMY_FACES)) {
    const { sources, sourcesSha256, imageSha256 } = manifest[armyFaceName(face)];
    const file = resolve(game, `public${iconUrl(armyFaceMeaning(face))}`);
    expect(armyFaceSourcesSha256(sources, game), `${file} is older than its model`).toBe(sourcesSha256);
    expect(createHash("sha256").update(readFileSync(file)).digest("hex"), file).toBe(imageSha256);
    expect(statSync(file).size, file).toBeLessThan(PICTURE_BUDGET_BYTES);
  }
});
