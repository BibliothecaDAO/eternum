import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CLIP_TROOP_MODELS } from "../../src/three/characters/clip-troops/clip-troop-models";
import { nonEmpty } from "../../src/testing/non-empty";
import { createModelIO } from "../lib/model-io.mjs";

const MODELS = new URL("../../public/models/", import.meta.url);
const SOLDIERS = Object.values(CLIP_TROOP_MODELS).map(({ file }) => file.replace("troops/", ""));
const PIECE_TRIANGLES = 600;
const SAME_PROPORTIONS = 0.05;

const io = await createModelIO();
const rootOf = async (file) => (await io.read(fileURLToPath(new URL(file, MODELS)))).getRoot();
const proportionsOf = (position) => {
  const [least, most] = [position.getMin([]), position.getMax([])];
  const [wide, high, deep] = most.map((value, axis) => value - least[axis]);
  return [wide / high, deep / high];
};
const paintedPiecesOf = (root) =>
  root
    .listNodes()
    .filter((node) => node.getMesh())
    .flatMap((node) => node.getMesh().listPrimitives())
    .filter((primitive) => primitive.getMaterial().getBaseColorTexture())
    .map((primitive) => ({
      material: primitive.getMaterial().getName(),
      triangles: primitive.getIndices().getCount() / 3,
      proportions: proportionsOf(primitive.getAttribute("POSITION")),
    }));
const bonesOf = (root) =>
  root
    .listSkins()
    .map((skin) =>
      skin
        .listJoints()
        .map((joint) => joint.getName())
        .toSorted(),
    )
    .toSorted((one, other) => one.length - other.length);

it("holds a light model of every soldier the game draws, and nothing else", () => {
  const files = readdirSync(new URL("troops/low/", MODELS)).filter((file) => file.endsWith(".glb"));
  expect(files.toSorted()).toEqual(SOLDIERS.toSorted());
});

describe.each(SOLDIERS)("%s on Low", (file) => {
  it("wears every painted piece of its whole model, each within its triangles and of the same proportions", async () => {
    const [low, whole] = await Promise.all([rootOf(`troops/low/${file}`), rootOf(`troops/${file}`)]);
    const pieces = paintedPiecesOf(whole);
    const light = new Map(paintedPiecesOf(low).map((piece) => [piece.material, piece]));
    nonEmpty(pieces).forEach(({ material, proportions }) => {
      const piece = light.get(material);
      expect(piece.triangles).toBeLessThanOrEqual(PIECE_TRIANGLES);
      nonEmpty(proportions).forEach((share, axis) =>
        expect(Math.abs(piece.proportions[axis] / share - 1), material).toBeLessThan(SAME_PROPORTIONS),
      );
    });
  });

  it("keeps the name of every part, by which army skins paint it", async () => {
    const partsOf = async (model) =>
      nonEmpty((await rootOf(model)).listNodes().filter((node) => node.getMesh()))
        .map((node) => node.getName())
        .toSorted();
    expect(await partsOf(`troops/low/${file}`)).toEqual(await partsOf(`troops/${file}`));
  });

  it("moves by the bones and clips of its whole model", async () => {
    const [low, whole] = await Promise.all([rootOf(`troops/low/${file}`), rootOf(`troops/${file}`)]);
    const clipsOf = (root) =>
      root
        .listAnimations()
        .map((clip) => clip.getName())
        .toSorted();
    expect([...new Set(bonesOf(low).map(String))]).toEqual([...new Set(bonesOf(whole).map(String))]);
    expect(clipsOf(low)).toEqual(clipsOf(whole));
  });
});
