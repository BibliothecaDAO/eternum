import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIP_TROOP_MODELS } from "../../src/three/characters/clip-troops/clip-troop-models.ts";
import { createModelIO } from "../lib/model-io.mjs";
import {
  compressThroughShippedPipeline,
  countOwnerCloth,
  dropGeometryCompression,
  readKtx2Pixels,
  setTexturePixels,
} from "../lib/troop-paint.mjs";
import { paintSurface } from "./skin-paint.mjs";
import { TROOP_SKINS } from "@bibliothecadao/types";
import { LEAST_DYED_SHARE, meshNamed } from "./troop-skin-list.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const modelsRoot = resolve(appRoot, "public/models");
const sourcesRoot = resolve(appRoot, "asset-sources/troop-skins");

await main(process.argv.slice(2));

async function main(requested) {
  const io = await createModelIO();
  const parts = readSource("parts.json");
  for (const skin of requestedSkins(requested)) {
    const document = await io.read(join(modelsRoot, CLIP_TROOP_MODELS[skin.troop].file));
    await paintSkin(document, skin, parts);
    dropGeometryCompression(document);
    await writeCompressedTextures(io, document, skin);
    process.stdout.write(`${skin.paint}: ${Object.values(skin.textures).join(", ")}\n`);
  }
}

function requestedSkins(paints) {
  const unknown = paints.filter((paint) => !TROOP_SKINS.some((skin) => skin.paint === paint));
  if (unknown.length > 0) throw new Error(`No skin is painted ${unknown.join(", ")}`);
  return TROOP_SKINS.filter((skin) => paints.length === 0 || paints.includes(skin.paint));
}

async function paintSkin(document, skin, parts) {
  const recipe = readSource(`${skin.paint}.json`);
  for (const [surface, meshName] of Object.entries(skin.meshes)) {
    const texture = colourTextureOf(document, meshName).setName(surface);
    const pixels = await readKtx2Pixels(texture.getImage());
    const shippedCloth = countOwnerCloth(pixels);
    await paintSurface(pixels, primitiveOf(document, meshName), {
      parts: parts[surface],
      layers: recipe[surface],
      readDrawing: (name) => readFileSync(join(sourcesRoot, name)),
    });
    if (surface === skin.dyed && countOwnerCloth(pixels) < shippedCloth * LEAST_DYED_SHARE) {
      throw new Error(`${skin.paint} paints over the owner's colour on its ${surface}`);
    }
    await setTexturePixels(texture, pixels);
  }
}

async function writeCompressedTextures(io, document, skin) {
  const workspace = mkdtempSync(join(tmpdir(), "troop-skin-"));
  try {
    const paintedModel = join(workspace, "painted.glb");
    await io.write(paintedModel, document);
    compressThroughShippedPipeline(paintedModel);
    const compressed = await io.read(paintedModel);
    for (const [surface, file] of Object.entries(skin.textures)) {
      const texture = compressed
        .getRoot()
        .listTextures()
        .find((candidate) => candidate.getName() === surface);
      mkdirSync(dirname(join(modelsRoot, file)), { recursive: true });
      writeFileSync(join(modelsRoot, file), texture.getImage());
    }
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

function colourTextureOf(document, meshName) {
  return primitiveOf(document, meshName).getMaterial().getBaseColorTexture();
}

function primitiveOf(document, meshName) {
  return meshNamed(document, meshName).listPrimitives()[0];
}

function readSource(name) {
  return JSON.parse(readFileSync(join(sourcesRoot, name), "utf8"));
}
