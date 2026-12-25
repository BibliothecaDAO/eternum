import { readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { CLIP_TROOP_MODELS } from "../../src/three/characters/clip-troops/clip-troop-models";
import { FRONTIER_BEASTS } from "../../src/three/structures/frontier-beast";
import { inLowFolder } from "../../src/three/utils/quality-model";
import { nonEmpty } from "../../src/testing/non-empty";
import { createModelIO } from "../lib/model-io.mjs";

const MODELS = new URL("../../public/models/", import.meta.url);
const BEASTS = Object.values(FRONTIER_BEASTS).map(({ path }) => path.replace("/models/", ""));
const FIGURES = [...Object.values(CLIP_TROOP_MODELS).map(({ file }) => file), ...BEASTS];
const TRIANGLES = { low: 4_000, whole: 48_000 };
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
      picture: primitive.getMaterial().getBaseColorTexture().getExtras().eternumContentHash,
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

it("holds a light model of every soldier and beast the map draws, and nothing else", () => {
  const folders = new Set(FIGURES.map((file) => dirname(inLowFolder(file))));
  const files = [...folders].flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, MODELS))
      .filter((file) => file.endsWith(".glb"))
      .map((file) => `${folder}/${file}`),
  );
  expect(files.toSorted()).toEqual(FIGURES.map(inLowFolder).toSorted());
});

describe.each(FIGURES)("%s on Low", (file) => {
  it("keeps to a figure's triangles, light on Low and whole elsewhere", async () => {
    const trianglesOf = async (model) =>
      nonEmpty((await rootOf(model)).listMeshes().flatMap((mesh) => mesh.listPrimitives())).reduce(
        (sum, piece) => sum + piece.getIndices().getCount() / 3,
        0,
      );
    expect(await trianglesOf(inLowFolder(file))).toBeLessThanOrEqual(TRIANGLES.low);
    expect(await trianglesOf(file)).toBeLessThanOrEqual(TRIANGLES.whole);
  });

  it("wears every painted piece of its whole model, in the same picture and proportions", async () => {
    const [low, whole] = await Promise.all([rootOf(inLowFolder(file)), rootOf(file)]);
    const pieces = paintedPiecesOf(whole);
    const light = new Map(paintedPiecesOf(low).map((piece) => [piece.material, piece]));
    nonEmpty(pieces).forEach(({ material, picture, proportions }) => {
      const piece = light.get(material);
      expect(picture).toMatch(/^[0-9a-f]{16,}$/);
      expect(piece.picture, `${material}: run pnpm build:low-figures`).toBe(picture);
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
    expect(await partsOf(inLowFolder(file))).toEqual(await partsOf(file));
  });

  it("moves by the bones and clips of its whole model", async () => {
    const [low, whole] = await Promise.all([rootOf(inLowFolder(file)), rootOf(file)]);
    const clipsOf = (root) =>
      root
        .listAnimations()
        .map((clip) => clip.getName())
        .toSorted();
    expect([...new Set(bonesOf(low).map(String))]).toEqual([...new Set(bonesOf(whole).map(String))]);
    expect(clipsOf(low)).toEqual(clipsOf(whole));
  });
});
