import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { SHIPPED_FLORA_IDS } from "../../src/three/terrain/terrain-prop-catalog";
import { createModelIO } from "../lib/model-io.mjs";

const FOLDER = new URL("../../public/models/terrain-flora/", import.meta.url);
const SPENT = { light: 210, far: 8 };
const PLACED_WITHIN = 0.06;

const io = await createModelIO();
const nodesOf = async (file) => (await io.read(fileURLToPath(new URL(file, FOLDER)))).getRoot().listNodes();
const low = new Map((await nodesOf("low.glb")).map((node) => [node.getName(), node]));
const today = await Promise.all(
  SHIPPED_FLORA_IDS.map(async (id) => (await nodesOf(`${id}.glb`)).find((node) => node.getName() === `${id}-a`)),
);

const primitiveOf = (node) => node.getMesh().listPrimitives()[0];
const boundsOf = (node) => {
  const at = node.getTranslation();
  const size = node.getScale();
  const position = primitiveOf(node).getAttribute("POSITION");
  const place = (point) => point.map((value, axis) => value * size[axis] + at[axis]);
  return { least: place(position.getMinNormalized([])), most: place(position.getMaxNormalized([])) };
};

it("holds the light and the far shape of every plant the game loads, and nothing else", () => {
  const loaded = SHIPPED_FLORA_IDS.flatMap((id) => Object.keys(SPENT).map((shape) => `${id}-a-${shape}`));
  expect([...low.keys()].sort()).toEqual(loaded.sort());
});

describe.each(today.map((plant) => [plant.getName(), plant]))("%s on Low", (name, plant) => {
  it.each(Object.entries(SPENT))("stands as high as today's in its %s shape, within its triangles", (shape, most) => {
    const node = low.get(`${name}-${shape}`);
    const primitive = primitiveOf(node);
    const [mine, its] = [boundsOf(node), boundsOf(plant)];

    expect(primitive.getIndices().getCount() / 3).toBeLessThanOrEqual(most);
    expect(Math.abs(mine.most[1] - its.most[1])).toBeLessThan(PLACED_WITHIN);
    expect(Math.abs(mine.least[1] - its.least[1])).toBeLessThan(PLACED_WITHIN);
    expect(primitive.listSemantics()).toEqual(expect.arrayContaining(primitiveOf(plant).listSemantics()));
  });

  it("carries the shared picture on its far shape alone", () => {
    expect(
      primitiveOf(low.get(`${name}-far`))
        .getMaterial()
        .getBaseColorTexture(),
    ).not.toBeNull();
    expect(
      primitiveOf(low.get(`${name}-light`))
        .getMaterial()
        .getBaseColorTexture(),
    ).toBeNull();
  });
});
