import { readFileSync } from "node:fs";
import {
  isOwnerCloth,
  leastRedOutOfOwnerCloth,
  linearToSrgb,
  luma,
  rampColour,
  saturation,
  srgbToLinear,
} from "../lib/troop-paint.mjs";

const PAINT = JSON.parse(
  readFileSync(new URL("../../asset-sources/frontier-stragglers/paint.json", import.meta.url), "utf8"),
);
const COMPRESSION_MARGIN = 1.15;

export function paintPixel(rgb) {
  return keepOutOfOwnerCloth(rampColour(PAINT[classifyPixel(rgb)], rgb));
}

function classifyPixel(rgb) {
  const sat = saturation(rgb);
  const hue = hueDegrees(rgb);
  const [r, g] = rgb;
  if (isOwnerCloth(rgb.map(srgbToLinear))) return "cloth";
  if (sat > 0.5 && hue >= 35 && hue <= 60 && luma(rgb) > 0.3) return "gold";
  if (sat > 0.18 && sat < 0.6 && hue >= 8 && hue < 35 && luma(rgb) > 0.5) return "skin";
  if (sat > 0.18 && r > g) return "leather";
  return "steel";
}

function keepOutOfOwnerCloth([r, g, b]) {
  const leastRed = leastRedOutOfOwnerCloth(srgbToLinear(b) * COMPRESSION_MARGIN);
  return [Math.max(r, linearToSrgb(leastRed)), g, b];
}

function hueDegrees([r, g, b]) {
  const hi = Math.max(r, g, b);
  const span = hi - Math.min(r, g, b);
  if (span === 0) return 0;
  const sector = hi === r ? ((g - b) / span) % 6 : hi === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return (sector * 60 + 360) % 360;
}
