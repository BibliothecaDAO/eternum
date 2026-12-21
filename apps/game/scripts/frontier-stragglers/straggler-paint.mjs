import { readFileSync } from "node:fs";

const PAINT = JSON.parse(
  readFileSync(new URL("../../asset-sources/frontier-stragglers/paint.json", import.meta.url), "utf8"),
);

export function paintPixel(rgb) {
  const ramp = PAINT[classifyPixel(rgb)];
  const t = smoothstep(ramp.from, ramp.to, luma(rgb));
  return keepOutOfOwnerCloth(mixHex(ramp.dark, ramp.light, t));
}

export function isOwnerCloth([r, g, b]) {
  return b > r * 1.15 && b > g * 1.02 && saturation([r, g, b]) > 0.1;
}

function classifyPixel(rgb) {
  const sat = saturation(rgb);
  const hue = hueDegrees(rgb);
  const [r, g] = rgb;
  if (isOwnerCloth(rgb)) return "cloth";
  if (sat > 0.5 && hue >= 35 && hue <= 60 && luma(rgb) > 0.3) return "gold";
  if (sat > 0.18 && sat < 0.6 && hue >= 8 && hue < 35 && luma(rgb) > 0.5) return "skin";
  if (sat > 0.18 && r > g) return "leather";
  return "steel";
}

function keepOutOfOwnerCloth([r, g, b]) {
  return [Math.max(r, b), g, b];
}

function mixHex(dark, light, t) {
  const [from, to] = [hexToRgb(dark), hexToRgb(light)];
  return from.map((value, index) => value + (to[index] - value) * t);
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
}

function luma([r, g, b]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(rgb) {
  const hi = Math.max(...rgb);
  return hi > 0 ? (hi - Math.min(...rgb)) / hi : 0;
}

function hueDegrees([r, g, b]) {
  const hi = Math.max(r, g, b);
  const span = hi - Math.min(r, g, b);
  if (span === 0) return 0;
  const sector = hi === r ? ((g - b) / span) % 6 : hi === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return (sector * 60 + 360) % 360;
}

function smoothstep(from, to, value) {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}
