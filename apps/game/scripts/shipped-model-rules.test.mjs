import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

import { Document } from "@gltf-transform/core";

import { createModelIO, encodeGlb, glbWithBinary, parseGlb } from "./lib/model-io.mjs";
import { nonEmpty } from "../src/testing/non-empty";

import { MODEL_TYPE_TO_FILE } from "../src/three/constants/army-constants";
import { isProceduralShipPath } from "../src/three/characters/ships/ship-kit";
import {
  geometryCompressionOf,
  hasGeometryCompression,
  lateClipStarts,
  oversizedTextures,
  stillChannelNames,
  textureImages,
} from "./shipped-model-rules.mjs";

const MODELS_DIR = resolve(fileURLToPath(new URL("../public/models", import.meta.url)));

const shippedModels = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return shippedModels(path);
    return entry.name.endsWith(".glb") ? [path] : [];
  });

const gltfOf = (path) => parseGlb(readFileSync(path)).json;

const sharedTextureReader = (path) => (uri) => readFileSync(join(dirname(path), uri));

const contentHashOf = (content) => createHash("sha256").update(content).digest("hex");

const SHARED_TEXTURES = "shared-textures";

const imageTypesOf = (path) => (gltfOf(path).images ?? []).map((image) => image.mimeType ?? image.uri);

const glbWithKtx2Image = (gltf, width, height) => {
  const ktx2 = Buffer.alloc(28);
  ktx2.writeUInt32LE(width, 20);
  ktx2.writeUInt32LE(height, 24);
  return encodeGlb(
    glbWithBinary(
      { ...gltf, bufferViews: [{ buffer: 0, byteLength: 28 }], images: [{ mimeType: "image/ktx2", bufferView: 0 }] },
      ktx2,
    ),
  );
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
    oversizedTextures(relative(MODELS_DIR, path), readFileSync(path), sharedTextureReader(path)),
  );

  expect(oversized).toEqual([]);
});

it("ships a texture that models of one folder share once, as a file of the folder each names by its content", () => {
  const models = shippedModels(MODELS_DIR);
  const holders = new Map();
  const misnamed = [];
  const named = new Set();
  for (const path of models) {
    for (const { index, uri, content, stampedHash } of textureImages(readFileSync(path), sharedTextureReader(path))) {
      const where = `${relative(MODELS_DIR, path)} image ${index}`;
      const contentHash = contentHashOf(content);
      if (uri) named.add(join(dirname(path), uri));
      if (uri && stampedHash !== contentHash) misnamed.push(`${where} names ${uri} but is stamped ${stampedHash}`);
      const key = `${dirname(path)}:${contentHash}`;
      holders.set(key, new Set([...(holders.get(key) ?? []), uri ? join(dirname(path), uri) : where]));
    }
  }
  const copies = [...holders.values()].filter((holder) => holder.size > 1).map((holder) => [...holder].join(", "));
  const unnamed = [...new Set(models.map((path) => join(dirname(path), SHARED_TEXTURES)))]
    .filter((folder) => existsSync(folder))
    .flatMap((folder) => readdirSync(folder).map((file) => join(folder, file)))
    .filter((file) => !named.has(file))
    .map((file) => relative(MODELS_DIR, file));

  expect({ copies, misnamed, unnamed }, "run pnpm --dir apps/game compress:models").toEqual({
    copies: [],
    misnamed: [],
    unnamed: [],
  });
  expect(named.size).toBeGreaterThan(0);
});

it("names a texture over its model's size, and lets a creature keep 1,024 px", () => {
  expect(oversizedTextures("new-buildings-opt/stable.glb", glbWithKtx2Image({}, 1_024, 1_024))).toEqual([
    "new-buildings-opt/stable.glb: KTX2 image 0 is 1024x1024, over 480px",
  ]);
  expect(oversizedTextures("new-buildings-opt/castle1.glb", glbWithKtx2Image({}, 768, 768))).toEqual([]);
  expect(
    oversizedTextures("biome-creatures/moose.glb", glbWithKtx2Image({ skins: [{ joints: [] }] }, 1_024, 512)),
  ).toEqual([]);
  expect(oversizedTextures("frontier/rigged/beast-hydra.glb", glbWithKtx2Image({}, 2_048, 2_048))).toEqual([
    "frontier/rigged/beast-hydra.glb: KTX2 image 0 is 2048x2048, over 1024px",
  ]);
});

it("ships every model's geometry compressed, Draco or meshopt, so no model downloads its vertices raw", () => {
  const raw = shippedModels(MODELS_DIR)
    .filter((path) => !hasGeometryCompression(gltfOf(path)))
    .map((path) => relative(MODELS_DIR, path));

  expect(raw).toEqual([]);
});

it("counts Draco and meshopt as geometry compression, and a texture extension alone as none", () => {
  expect(hasGeometryCompression({ extensionsUsed: ["KHR_draco_mesh_compression"] })).toBe(true);
  expect(hasGeometryCompression({ extensionsUsed: ["KHR_texture_basisu", "EXT_meshopt_compression"] })).toBe(true);
  expect(hasGeometryCompression({ extensionsUsed: ["KHR_texture_basisu"] })).toBe(false);
  expect(hasGeometryCompression({})).toBe(false);
});

it("keeps every army model's vertices where its file puts them, since the army model draws a mesh's geometry without its node", () => {
  const quantized = Object.values(MODEL_TYPE_TO_FILE)
    .filter((path) => !isProceduralShipPath(path))
    .filter((path) => (gltfOf(join(MODELS_DIR, path)).extensionsUsed ?? []).includes("KHR_mesh_quantization"));

  expect(Object.values(MODEL_TYPE_TO_FILE).some((path) => path.startsWith("units/"))).toBe(true);
  expect(quantized).toEqual([]);
});

it("gives meshopt to a skinned model, drawn as its whole scene, and Draco to a static one, drawn from its geometry alone", () => {
  expect(geometryCompressionOf({ skins: [{ joints: [0] }] })).toBe("meshopt");
  expect(geometryCompressionOf({ skins: [] })).toBe("draco");
  expect(geometryCompressionOf({})).toBe("draco");
});

it("ships every model's animation clips starting at their first frame, so no clip opens on a held pose", () => {
  const late = shippedModels(MODELS_DIR).flatMap((path) =>
    lateClipStarts(gltfOf(path)).map((clip) => `${relative(MODELS_DIR, path)}: ${clip}`),
  );
  expect(late).toEqual([]);
});

it("names a clip whose keys start past a twentieth of a second, and passes one that starts at zero", () => {
  const clipFrom = (name, start) => ({ name, samplers: [{ input: start === 0 ? 0 : 1 }] });
  const gltf = {
    accessors: [{ min: [0] }, { min: [4.5] }],
    animations: [clipFrom("idle", 0), clipFrom("attack", 4.5)],
  };
  expect(lateClipStarts(gltf)).toEqual(["clip attack starts at 4.50 s"]);
  expect(
    lateClipStarts({ accessors: [{ min: [0.04] }], animations: [{ name: "idle", samplers: [{ input: 0 }] }] }),
  ).toEqual([]);
});

it("ships no meshopt model with an animation channel that only holds its bone's rest pose", async () => {
  const io = await createModelIO();
  const animated = shippedModels(MODELS_DIR).filter((path) => {
    const gltf = gltfOf(path);
    return (gltf.animations ?? []).length > 0 && (gltf.extensionsUsed ?? []).includes("EXT_meshopt_compression");
  });
  const still = await Promise.all(
    nonEmpty(animated).map(async (path) =>
      stillChannelNames(await io.read(path)).map((channel) => `${relative(MODELS_DIR, path)}: ${channel}`),
    ),
  );
  expect(still.flat()).toEqual([]);
});

it("names a channel whose every key is its bone's rest pose, and passes one that moves", () => {
  const document = new Document();
  const buffer = document.createBuffer();
  const times = document
    .createAccessor()
    .setType("SCALAR")
    .setArray(new Float32Array([0, 1]))
    .setBuffer(buffer);
  const clip = document.createAnimation("idle");
  const channelOf = (name, values) => {
    const node = document.createNode(name).setTranslation([0, 1, 0]);
    const output = document.createAccessor().setType("VEC3").setArray(new Float32Array(values)).setBuffer(buffer);
    const sampler = document.createAnimationSampler().setInput(times).setOutput(output);
    clip
      .addSampler(sampler)
      .addChannel(
        document.createAnimationChannel().setTargetNode(node).setTargetPath("translation").setSampler(sampler),
      );
  };
  channelOf("Spine", [0, 1, 0, 0, 1.00005, 0]);
  channelOf("Hips", [0, 1, 0, 0, 1.2, 0]);
  expect(stillChannelNames(document)).toEqual(["Spine.translation"]);
});
