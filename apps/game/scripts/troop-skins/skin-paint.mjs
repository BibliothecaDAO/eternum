import sharp from "sharp";
import { hexToRgb, luma, rampColour, saturation, smoothstep } from "../lib/troop-paint.mjs";
import { bakePartMap, bleedPastIslands, edgeDistances, selectPart } from "./part-map.mjs";

export async function paintSurface({ data: pixels, info }, primitive, { parts, layers, readDrawing }) {
  const size = info.width;
  const map = bakePartMap(primitive, size);
  const source = Uint8ClampedArray.from(pixels);
  for (const layer of layers) {
    const mask = selectPart(map, layer.part ? partNamed(parts, layer.part) : {});
    const inkAt = await resolveInk(layer, { map, mask, source, size, readDrawing });
    for (let texel = 0; texel < mask.length; texel++) {
      const ink = mask[texel] ? inkAt(texel) : null;
      if (ink) blend(pixels, texel * 4, ink);
    }
  }
  bleedPastIslands(map, pixels);
}

function partNamed(parts, name) {
  const part = parts[name];
  if (!part) throw new Error(`Unknown part ${name}`);
  return part;
}

async function resolveInk(layer, canvas) {
  if (layer.drawing) return drawnInk(layer, canvas);
  if (layer.border) return borderInk(layer, canvas);
  if (layer.cells) return cellInk(layer, canvas);
  return rampInk(layer, canvas);
}

function rampInk({ ramp, tone }, { source }) {
  return (texel) => {
    const rgb = rgbAt(source, texel);
    if (tone && !matchesTone(rgb, tone)) return null;
    return [...rampColour(ramp, rgb), 1];
  };
}

function borderInk({ border, color }, { map, mask }) {
  const distances = edgeDistances(map, mask, border.along);
  const ink = hexToRgb(color);
  return (texel) => {
    const reach = border.teeth ? border.width + toothAt(map, texel, border.teeth) : border.width;
    const inside = Math.min(distances[texel] - (border.from ?? 0), reach - distances[texel]);
    return inside > -0.5 ? [...ink, Math.min(1, inside + 0.5)] : null;
  };
}

function toothAt(map, texel, { axis, period, depth, sharpness = 1 }) {
  const phase = (((map.position[texel * 3 + axis] / period) % 1) + 1) % 1;
  return depth * (1 - Math.abs(phase * 2 - 1)) ** sharpness;
}

function cellInk({ cells, color }, { map }) {
  const ink = hexToRgb(color);
  return (texel) => {
    const point = [0, 1, 2].map((axis) => map.position[texel * 3 + axis] / cells.size);
    const { nearest, gap, distance } = nearestCells(point);
    const line = cells.line && isVeined(point, cells) ? 1 - smoothstep(cells.line * 0.5, cells.line, gap) : 0;
    const facet = cells.facet ? cells.facet * nearest : 0;
    const spot = cells.spot && nearest < cells.share ? 1 - smoothstep(cells.spot * 0.7, cells.spot, distance) : 0;
    const strength = Math.max(line, facet, spot) * (cells.strength ?? 1);
    return strength > 0.01 ? [...ink, strength] : null;
  };
}

function isVeined(point, { veined = 1 }) {
  return veined === 1 || nearestCells(point.map((value) => value * 0.6 + 7)).nearest < veined;
}

function nearestCells(point) {
  const base = point.map(Math.floor);
  let [first, second, nearest] = [Infinity, Infinity, 0];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = [base[0] + dx, base[1] + dy, base[2] + dz];
        const distance = Math.hypot(...cell.map((value, axis) => value + hash(cell, axis) - point[axis]));
        if (distance < first) [second, first, nearest] = [first, distance, hash(cell, 3)];
        else if (distance < second) second = distance;
      }
    }
  }
  return { nearest, gap: second - first, distance: first };
}

function hash([x, y, z], salt) {
  let value =
    Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(salt, 1274126177);
  value = Math.imul(value ^ (value >>> 13), 1103515245);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

async function drawnInk({ drawing }, { size, readDrawing }) {
  const { data } = await sharp(readDrawing(drawing))
    .resize(size, size)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return (texel) => {
    const at = texel * 4;
    return data[at + 3] === 0 ? null : [data[at] / 255, data[at + 1] / 255, data[at + 2] / 255, data[at + 3] / 255];
  };
}

function blend(pixels, at, [r, g, b, alpha]) {
  [r, g, b].forEach((value, channel) => {
    pixels[at + channel] = Math.round(pixels[at + channel] * (1 - alpha) + value * 255 * alpha);
  });
}

function rgbAt(source, texel) {
  return [source[texel * 4], source[texel * 4 + 1], source[texel * 4 + 2]].map((value) => value / 255);
}

function matchesTone(rgb, { saturation: [low, high] = [0, 1], luma: [darkest, lightest] = [0, 1] }) {
  const chroma = saturation(rgb);
  const brightness = luma(rgb);
  return chroma >= low && chroma <= high && brightness >= darkest && brightness <= lightest;
}
