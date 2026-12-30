import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createModelIO } from "../lib/model-io.mjs";
import {
  compressThroughShippedPipeline,
  dropGeometryCompression,
  linearToSrgb,
  readKtx2Pixels,
  setTexturePixels,
  srgbToLinear,
} from "../lib/troop-paint.mjs";
import { STRAGGLER_DELIVERIES } from "./straggler-deliveries.mjs";
import { paintPixel } from "./straggler-paint.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const modelsRoot = resolve(appRoot, "public/models");
const KEPT_TEXTURES = new Set(["shield_logo_placeholder"]);

await main();

async function main() {
  const io = await createModelIO();
  for (const { source, file } of STRAGGLER_DELIVERIES) {
    const document = await io.read(join(modelsRoot, source));
    await repaintDocument(document);
    dropGeometryCompression(document);
    mkdirSync(dirname(join(modelsRoot, file)), { recursive: true });
    await io.write(join(modelsRoot, file), document);
    compressThroughShippedPipeline(file);
    process.stdout.write(`${source} -> ${file}\n`);
  }
}

async function repaintDocument(document) {
  const root = document.getRoot();
  const colourTextures = new Set(root.listMaterials().flatMap((material) => material.getBaseColorTexture() ?? []));
  for (const texture of colourTextures) {
    if (KEPT_TEXTURES.has(texture.getName())) continue;
    const pixels = await readKtx2Pixels(texture.getImage());
    repaintPixels(pixels.data);
    await setTexturePixels(texture, pixels);
  }
  for (const material of root.listMaterials()) {
    if (material.getBaseColorTexture()) continue;
    const [r, g, b, a] = material.getBaseColorFactor();
    material.setBaseColorFactor([...paintPixel([r, g, b].map(linearToSrgb)).map(srgbToLinear), a]);
  }
}

function repaintPixels(data) {
  for (let at = 0; at < data.length; at += 4) {
    const painted = paintPixel([data[at] / 255, data[at + 1] / 255, data[at + 2] / 255]);
    for (let channel = 0; channel < 3; channel++) data[at + channel] = Math.round(painted[channel] * 255);
  }
}
