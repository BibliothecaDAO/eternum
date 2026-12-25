import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";

const kit = fileURLToPath(new URL("../public/images/kit/", import.meta.url));

const set = JSON.parse(readFileSync(new URL("../src/three/constants/kit-set.json", import.meta.url), "utf8"));

const metalOf = async (file) => (await sharp(`${kit}${file}`).stats()).channels[0].max;

it("keeps a small face's ring at half the large one's width", async () => {
  const small = readdirSync(kit).filter((file) => /^rank[a-z]+small-rest/.test(file));
  const widthOf = async (file) => (await sharp(`${kit}${file}`).metadata()).width;
  const widths = await Promise.all(
    small.map(async (file) => [file, await widthOf(file), await widthOf(file.replace("small", ""))]),
  );
  expect(nonEmpty(widths).filter(([, own, large]) => own > large / 2)).toEqual([]);
});

it("ships a rim for the pieces that wear one, and for no other", () => {
  const worn = Object.keys(set).filter((piece) => set[piece].drawn.includes("mask"));
  const shipped = readdirSync(kit).filter((file) => file.endsWith("-mask.webp"));
  expect(shipped).toEqual(nonEmpty(worn).map((piece) => `${piece}-mask.webp`));
});

it("gives every drawn piece a rim that a coloured edge can dye", async () => {
  const masks = readdirSync(kit).filter((file) => file.endsWith("-mask.webp"));
  const metals = await Promise.all(masks.map(async (file) => ({ file, metal: await metalOf(file) })));
  expect(nonEmpty(metals).filter(({ metal }) => metal < 200)).toEqual([]);
});
