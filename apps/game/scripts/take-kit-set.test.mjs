import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";

const kit = fileURLToPath(new URL("../public/images/kit/", import.meta.url));

it("keeps a small face's ring at half the large one's width", async () => {
  const small = readdirSync(kit).filter((file) => /^rank[a-z]+small-rest/.test(file));
  const widthOf = async (file) => (await sharp(`${kit}${file}`).metadata()).width;
  const widths = await Promise.all(
    small.map(async (file) => [file, await widthOf(file), await widthOf(file.replace("small", ""))]),
  );
  expect(nonEmpty(widths).filter(([, own, large]) => own > large / 2)).toEqual([]);
});
