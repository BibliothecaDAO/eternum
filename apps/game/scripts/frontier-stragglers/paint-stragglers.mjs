import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { createModelIO } from "../lib/model-io.mjs";
import { GEOMETRY_COMPRESSION } from "../shipped-model-rules.mjs";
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
    texture.setImage(await repaintImage(decodeKtx2(texture.getImage()))).setMimeType("image/png");
  }
  for (const material of root.listMaterials()) {
    if (material.getBaseColorTexture()) continue;
    const [r, g, b, a] = material.getBaseColorFactor();
    material.setBaseColorFactor([...paintPixel([r, g, b].map(linearToSrgb)).map(srgbToLinear), a]);
  }
}

function dropGeometryCompression(document) {
  const compression = document.getRoot().listExtensionsUsed();
  compression.find((extension) => GEOMETRY_COMPRESSION.includes(extension.extensionName))?.dispose();
}

function compressThroughShippedPipeline(file) {
  const result = spawnSync(process.execPath, ["scripts/compress-models.mjs", "--only", file], {
    cwd: appRoot,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`compress-models failed for ${file}`);
}

function decodeKtx2(bytes) {
  const workspace = mkdtempSync(join(tmpdir(), "straggler-paint-"));
  try {
    const ktxPath = join(workspace, "texture.ktx2");
    const pngPath = join(workspace, "texture.png");
    writeFileSync(ktxPath, bytes);
    const result = spawnSync("ktx", ["extract", "--transcode", "rgba8", ktxPath, pngPath], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ktx extract failed:\n${result.stdout}${result.stderr}`);
    return readFileSync(pngPath);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

async function repaintImage(pngBytes) {
  const { data, info } = await sharp(pngBytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let at = 0; at < data.length; at += 4) {
    const painted = paintPixel([data[at] / 255, data[at + 1] / 255, data[at + 2] / 255]);
    for (let channel = 0; channel < 3; channel++) data[at + channel] = Math.round(painted[channel] * 255);
  }
  return sharp(data, { raw: info }).png().toBuffer();
}

function srgbToLinear(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value) {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}
