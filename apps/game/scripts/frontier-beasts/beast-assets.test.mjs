import { readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco from "draco3dgltf";
import { it, expect } from "vitest";
import { BEASTS, DEEP_BEASTS, DEEPLESS_FOURTH_LAYER_BEASTS, beastModel } from "@bibliothecadao/types";
import {
  FRONTIER_BEASTS,
  RIGGED_FRONTIER_BEAST_SPECIES,
  STATIC_FRONTIER_BEAST_SPECIES,
} from "../../src/three/structures/frontier-beast";
import { RIGGED_BEAST_SPECS } from "../../src/three/structures/rigged-beasts";
import { readSkinnedIdleGeometry } from "../frontier/verify-beast-placement.mjs";
import { assertDeliveredAsset } from "../tripo/ship-model.mjs";
import { BEAST_BUDGET } from "./beast-budget.mjs";

const largestBeastScale = (species) => {
  const rows = [
    ...Object.values(BEASTS),
    ...Object.values(DEEPLESS_FOURTH_LAYER_BEASTS),
    ...Object.values(DEEP_BEASTS),
  ];
  const scales = rows.filter((row) => beastModel(row) === species).map((row) => row.scale);
  if (scales.length === 0) throw new Error(`No beast row stands on the ${species} model`);
  return Math.max(...scales);
};

const staticDeliveries = STATIC_FRONTIER_BEAST_SPECIES.map((species) => ({
  species,
  directory: "public/models/frontier",
  maxScale: largestBeastScale(species),
}));

const riggedDeliveries = RIGGED_FRONTIER_BEAST_SPECIES.map((species) => ({
  species,
  spec: RIGGED_BEAST_SPECS[species],
  maxScale: largestBeastScale(species),
}));

async function createBeastReader() {
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "draco3d.decoder": await draco.createDecoderModule() });
}

it("keeps only catalogued production beast deliveries with no retired static duplicates or .blend sculpts", () => {
  const staticModels = readdirSync(new URL("../../public/models/frontier/", import.meta.url));
  const riggedModels = readdirSync(new URL("../../public/models/frontier/rigged/", import.meta.url));
  const sources = readdirSync(new URL("../../asset-sources/frontier-beasts/refined/", import.meta.url));
  expect(staticModels.filter((name) => /^beast-.*\.glb$/.test(name)).sort()).toEqual(
    STATIC_FRONTIER_BEAST_SPECIES.map((name) => `beast-${name}.glb`).sort(),
  );
  expect(riggedModels.filter((name) => /^beast-.*\.glb$/.test(name)).sort()).toEqual(
    RIGGED_FRONTIER_BEAST_SPECIES.map((species) => basename(FRONTIER_BEASTS[species].path)).sort(),
  );
  expect(sources.filter((name) => name.endsWith(".blend"))).toEqual([]);
});

for (const { species, directory, maxScale } of staticDeliveries) {
  it(`${directory}/${species}: delivered static beast fits the hex and retains paint, provenance and budgets`, async () => {
    const modelPath = fileURLToPath(new URL(`../../${directory}/beast-${species}.glb`, import.meta.url));
    const io = await createBeastReader();
    const { root, triangles } = await assertDeliveredAsset(io, modelPath, "beast", BEAST_BUDGET);
    expect(root.listAnimations()).toHaveLength(0);
    expect(triangles).toBeGreaterThan(BEAST_BUDGET.minTriangles);
    const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
    expect(primitives.some((primitive) => primitive.getMaterial()?.getBaseColorTexture() !== null)).toBe(true);
    expect(primitives.some((primitive) => primitive.getAttribute("TEXCOORD_0") !== null)).toBe(true);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const primitive of primitives) {
      const positions = primitive.getAttribute("POSITION");
      for (let i = 0; i < positions.getCount(); i++) {
        const [x, y, z] = positions.getElement(i, []);
        expect(Math.hypot(x, z) * maxScale).toBeLessThanOrEqual(Math.sqrt(3) / 2 + 0.001);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    expect(minY).toBeLessThan(0.03);
    expect(maxY).toBeGreaterThan(BEAST_BUDGET.minHeight);
  });
}

for (const { species, spec, maxScale } of riggedDeliveries) {
  it(`${spec.path} (${species}): rigged beast carries skeleton, clips, VFX bones, textures and fits the hex`, async () => {
    const modelPath = fileURLToPath(new URL(`../../public${spec.path}`, import.meta.url));
    const io = await createBeastReader();
    const root = (await io.read(modelPath)).getRoot();
    expect(root.listSkins().length).toBeGreaterThan(0);
    const animationNames = root.listAnimations().map((animation) => animation.getName());
    expect(animationNames).toEqual(expect.arrayContaining(["idle", "attack", "death"]));
    const primitives = root.listMeshes().flatMap((mesh) => mesh.listPrimitives());
    expect(primitives.some((primitive) => primitive.getMaterial()?.getBaseColorTexture() !== null)).toBe(true);
    expect(primitives.some((primitive) => primitive.getAttribute("TEXCOORD_0") !== null)).toBe(true);
    const nodeNames = new Set(root.listNodes().map((node) => node.getName().replaceAll(":", "")));
    if (spec.attack.kind !== "blow") expect(nodeNames.has(spec.attack.bone)).toBe(true);
    if (spec.aura) expect(nodeNames.has(spec.aura.bone)).toBe(true);

    const { vertices } = await readSkinnedIdleGeometry(modelPath);
    expect(vertices.length).toBeGreaterThan(0);
    const maxY = Math.max(...vertices.map(([, y]) => y));
    expect(spec.idleHeight).toBeCloseTo(maxY, 2);
    const effectiveScale = maxScale * spec.fitScale;
    for (const [x, , z] of vertices) {
      for (const angle of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        expect(Math.abs(x * Math.cos(angle) + z * Math.sin(angle)) * effectiveScale).toBeLessThanOrEqual(
          Math.sqrt(3) / 2 + 0.001,
        );
      }
    }
  });
}
