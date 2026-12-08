import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { oversizedTextures } from "./model-texture-sizes.mjs";

const MODELS_DIR = resolve(fileURLToPath(new URL("../public/models", import.meta.url)));

const shippedModels = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return shippedModels(path);
    return entry.name.endsWith(".glb") ? [path] : [];
  });

const imageTypesOf = (path) => {
  const glb = readFileSync(path);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8"));
  return (json.images ?? []).map((image) => image.mimeType ?? image.uri);
};

const chunk = (type, data) => {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(data.length, 0);
  header.writeUInt32LE(type, 4);
  return Buffer.concat([header, data]);
};

const glbWithKtx2Image = (gltf, width, height) => {
  const ktx2 = Buffer.alloc(28);
  ktx2.writeUInt32LE(width, 20);
  ktx2.writeUInt32LE(height, 24);
  const json = Buffer.from(
    JSON.stringify({
      ...gltf,
      bufferViews: [{ buffer: 0, byteLength: 28 }],
      images: [{ mimeType: "image/ktx2", bufferView: 0 }],
    }).padEnd(160),
  );
  return Buffer.concat([Buffer.alloc(12), chunk(0x4e4f534a, json), chunk(0x004e4942, ktx2)]);
};

it("ships every model's textures as KTX2, which the GPU keeps compressed, so none is decoded and uploaded whole", () => {
  const models = shippedModels(MODELS_DIR);
  const uncompressed = models.flatMap((path) =>
    imageTypesOf(path)
      .filter((type) => type !== "image/ktx2")
      .map((type) => `${relative(MODELS_DIR, path)}: ${type}`),
  );

  expect(models.length).toBeGreaterThan(0);
  expect(uncompressed).toEqual([]);
});

it("ships every model's textures within its size: 1,024 px for a creature, 768 for the hero castle, 480 for the rest", () => {
  const oversized = shippedModels(MODELS_DIR).flatMap((path) =>
    oversizedTextures(relative(MODELS_DIR, path), readFileSync(path)),
  );

  expect(oversized).toEqual([]);
});

it("names a texture over its model's size, and lets a creature keep 1,024 px", () => {
  expect(oversizedTextures("new-buildings-opt/stable.glb", glbWithKtx2Image({}, 1_024, 1_024))).toEqual([
    "new-buildings-opt/stable.glb: KTX2 image 0 is 1024x1024, over 480px",
  ]);
  expect(oversizedTextures("new-buildings-opt/castle1.glb", glbWithKtx2Image({}, 768, 768))).toEqual([]);
  expect(
    oversizedTextures("biome-creatures/moose.glb", glbWithKtx2Image({ skins: [{ joints: [] }] }, 1_024, 512)),
  ).toEqual([]);
  expect(oversizedTextures("frontier/beast-hydra.glb", glbWithKtx2Image({}, 2_048, 2_048))).toEqual([
    "frontier/beast-hydra.glb: KTX2 image 0 is 2048x2048, over 1024px",
  ]);
});
