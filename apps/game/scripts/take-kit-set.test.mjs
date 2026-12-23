import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";

const kit = fileURLToPath(new URL("../public/images/kit/", import.meta.url));

const metalOf = async (file) => (await sharp(`${kit}${file}`).stats()).channels[0].max;

it("gives every drawn piece a rim that a coloured edge can dye", async () => {
  const masks = readdirSync(kit).filter((file) => file.endsWith("-mask.webp"));
  const metals = await Promise.all(masks.map(async (file) => ({ file, metal: await metalOf(file) })));
  expect(nonEmpty(metals).filter(({ metal }) => metal < 200)).toEqual([]);
});
