import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import sharp from "sharp";
import { GEOMETRY_COMPRESSION } from "../shipped-model-rules.mjs";

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const BASIS_FOLDER = resolve(appRoot, "public/basis-v2");
const RGBA8_FORMAT = 13;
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
  const { KTX2File } = await loadBasisTranscoder();
  const file = new KTX2File(new Uint8Array(bytes));
  try {
    if (!file.isValid() || !file.startTranscoding()) throw new Error("not a readable KTX2 texture");
    const info = { width: file.getWidth(), height: file.getHeight(), channels: 4 };
    const data = Buffer.alloc(file.getImageTranscodedSizeInBytes(0, 0, 0, RGBA8_FORMAT));
    if (!file.transcodeImage(data, 0, 0, 0, RGBA8_FORMAT, 0, -1, -1)) throw new Error("KTX2 transcoding failed");
    return { data, info };
  } finally {
    file.close();
    file.delete();
  }
}

async function loadBasisTranscoder() {
  const source = readFileSync(resolve(BASIS_FOLDER, "basis_transcoder.js"), "utf8");
  const wasmBinary = readFileSync(resolve(BASIS_FOLDER, "basis_transcoder.wasm"));
  const transcoder = await compileFunction(`${source}\nreturn BASIS;`, ["require", "__dirname"])(
    createRequire(import.meta.url),
    BASIS_FOLDER,
  )({ wasmBinary });
  transcoder.initializeBasis();
  return transcoder;
}

export function countOwnerCloth({ data }) {
  let cloth = 0;
  for (let at = 0; at < data.length; at += 4) {
    if (isOwnerCloth([data[at], data[at + 1], data[at + 2]].map((value) => srgbToLinear(value / 255)))) cloth += 1;
  }
  return cloth;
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
