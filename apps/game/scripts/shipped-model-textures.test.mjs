import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const MODELS_DIR = resolve(fileURLToPath(new URL("../public/models", import.meta.url)));

const shippedModels = (directory) =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return shippedModels(path);
    return entry.name.endsWith(".glb") ? [path] : [];
  });

const imageTypesOf = (path) => {
  const glb = readFileSync(path);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString("utf8"));
  return (json.images ?? []).map((image) => image.mimeType ?? image.uri);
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
