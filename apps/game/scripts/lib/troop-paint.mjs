import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { GEOMETRY_COMPRESSION } from "../shipped-model-rules.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CLOTH_MASK = JSON.parse(readFileSync(resolve(appRoot, "src/three/materials/tripo-model-material.json"), "utf8"))
  .troop.clothMask;

export function isOwnerCloth(linearRgb) {
  const [r, g, b] = linearRgb;
  return (
    b > r * CLOTH_MASK.blueOverRed &&
    b > g * CLOTH_MASK.blueOverGreen &&
    saturation(linearRgb) > CLOTH_MASK.saturationFrom
  );
}

export function leastRedOutOfOwnerCloth(linearBlue) {
  return linearBlue / CLOTH_MASK.blueOverRed;
}

export function srgbToLinear(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(value) {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

export function rampColour({ dark, light, from, to }, rgb) {
  const [low, high] = [hexToRgb(dark), hexToRgb(light)];
  const t = smoothstep(from, to, luma(rgb));
  return low.map((value, channel) => value + (high[channel] - value) * t);
}

export function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
}

export function luma([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function saturation(rgb) {
  const hi = Math.max(...rgb);
  return hi > 0 ? (hi - Math.min(...rgb)) / hi : 0;
}

export function smoothstep(from, to, value) {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

export async function readKtx2Pixels(bytes) {
  const workspace = mkdtempSync(join(tmpdir(), "troop-paint-"));
  try {
    const ktxPath = join(workspace, "texture.ktx2");
    const pngPath = join(workspace, "texture.png");
    writeFileSync(ktxPath, bytes);
    const result = spawnSync("ktx", ["extract", "--transcode", "rgba8", ktxPath, pngPath], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ktx extract failed:\n${result.stdout}${result.stderr}`);
    return await sharp(pngPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

export async function setTexturePixels(texture, { data, info }) {
  texture.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType("image/png");
}

export function dropGeometryCompression(document) {
  const compression = document.getRoot().listExtensionsUsed();
  compression.find((extension) => GEOMETRY_COMPRESSION.includes(extension.extensionName))?.dispose();
}

export function compressThroughShippedPipeline(file) {
  const result = spawnSync(process.execPath, ["scripts/compress-models.mjs", "--only", file], {
    cwd: appRoot,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error(`compress-models failed for ${file}`);
}
