import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const MODEL_RENDERER = "src/ui/features/debug/kit-lab/render-model.ts";

const REALM_SUPPORT_SOURCE_FILES = [
  "src/three/structures/realm-support-kit.ts",
  "src/three/structures/realm-kit-primitives.ts",
  "src/three/structures/procgen-masonry-material.ts",
];

const NATURE_SOURCE_FILES = [
  "src/three/structures/nature-kit.ts",
  "src/three/terrain/terrain-palette.ts",
  "src/three/structures/realm-kit-primitives.ts",
  "src/three/structures/building-motion-material.ts",
  "src/three/structures/procgen-masonry-material.ts",
];

const REWARD_TILE_SOURCE_FILES = [
  "src/three/structures/reward-tile-kit.ts",
  "src/three/structures/procgen-masonry-material.ts",
];

const RIFT_SOURCE_FILES = [
  ...REWARD_TILE_SOURCE_FILES,
  "src/three/structures/rift-kit.ts",
  "src/three/terrain/terrain-rift.ts",
  "src/three/terrain/terrain-rift-node.ts",
  "src/three/terrain/terrain-rift-shell.ts",
];

export function proceduralModelSourceFiles(model) {
  if (model.startsWith("procedural:realm-support:")) return REALM_SUPPORT_SOURCE_FILES;
  if (model === "procedural:nature:pasture")
    return [
      ...NATURE_SOURCE_FILES,
      "src/three/structures/paddock.ts",
      "src/three/structures/plot-rim.ts",
      "src/three/structures/realm-support-kit.ts",
    ];
  if (model === "procedural:nature:pond")
    return [
      ...NATURE_SOURCE_FILES,
      MODEL_RENDERER,
      "src/three/terrain/terrain-material.ts",
      "src/three/terrain/terrain-village-map.ts",
      "src/three/terrain/terrain-ground-node.ts",
      "src/three/terrain/terrain-water-node.ts",
    ];
  if (model.startsWith("procedural:nature:")) return NATURE_SOURCE_FILES;
  if (model.startsWith("procedural:reward-tile:rift")) return RIFT_SOURCE_FILES;
  if (model.startsWith("procedural:reward-tile:")) return REWARD_TILE_SOURCE_FILES;
  return null;
}

export function buildingThumbnailModelSha256(model, gameDir) {
  const sources = proceduralModelSourceFiles(model);
  if (sources) {
    const combined = Buffer.concat(sources.map((file) => readFileSync(resolve(gameDir, file))));
    return createHash("sha256").update(combined).digest("hex");
  }
  return createHash("sha256")
    .update(readFileSync(resolve(gameDir, `public${model}`)))
    .digest("hex");
}
