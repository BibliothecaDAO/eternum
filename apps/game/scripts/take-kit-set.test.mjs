import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { nonEmpty } from "../src/testing/non-empty";

const kit = fileURLToPath(new URL("../public/images/kit/", import.meta.url));

const metalOf = async (file) => (await sharp(file).stats()).channels[0].max;

it("keeps a small face's ring at half the large one's width", async () => {
  const small = readdirSync(kit).filter((file) => /^rank[a-z]+small-rest/.test(file));
  const widthOf = async (file) => (await sharp(`${kit}${file}`).metadata()).width;
  const widths = await Promise.all(
    small.map(async (file) => [file, await widthOf(file), await widthOf(file.replace("small", ""))]),
  );
  expect(nonEmpty(widths).filter(([, own, large]) => own > large / 2)).toEqual([]);
});

describe.each(["launcher", "match"])("the %s's own set", (look) => {
  const own = `${kit}${look}/`;
  const set = JSON.parse(readFileSync(new URL(`../src/three/constants/kit/${look}/set.json`, import.meta.url), "utf8"));

  it("holds the pictures its pieces are drawn in, and no other", () => {
    const drawn = Object.entries(set).flatMap(([piece, { drawn: states }]) =>
      states.map((state) => `${piece}-${state}.webp`),
    );
    expect(readdirSync(own).toSorted()).toEqual(nonEmpty(drawn).toSorted());
  });

  it("gives every drawn rim metal that a coloured edge can dye", async () => {
    const masks = readdirSync(own).filter((file) => file.endsWith("-mask.webp"));
    const metals = await Promise.all(masks.map(async (file) => ({ file, metal: await metalOf(`${own}${file}`) })));
    expect(nonEmpty(metals).filter(({ metal }) => metal < 200)).toEqual([]);
  });
});
