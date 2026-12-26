import { readdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";
import { CASTLE_PICTURES } from "../src/three/cosmetics/realm-skins";
import { castlePictureUrl } from "../src/ui/design-system/icon-meaning";

const folder = resolve(fileURLToPath(new URL("..", import.meta.url)), "public/images/castles");

it("ships a picture of every castle a player can wear at every rank, and no other", () => {
  const wanted = nonEmpty(CASTLE_PICTURES).map(({ skin, rank }) => basename(castlePictureUrl(skin, rank)));
  expect(readdirSync(folder).sort()).toEqual(wanted.sort());
});
