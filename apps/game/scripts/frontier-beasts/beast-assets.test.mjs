import { readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { it, expect } from "vitest";
import { BEASTS, DEEP_BEASTS, DEEP_SHADOW, DEEPLESS_FOURTH_LAYER_BEASTS, beastModel } from "@bibliothecadao/types";
import { FRONTIER_BEASTS, FRONTIER_BEAST_SPECIES } from "../../src/three/structures/frontier-beast";
import { RIGGED_BEAST_SPECS } from "../../src/three/structures/rigged-beasts";
import { readSkinnedIdleGeometry } from "../frontier/verify-beast-placement.mjs";
import { createModelIO } from "../lib/model-io.mjs";
import { nonEmpty } from "../../src/testing/non-empty";

const largestBeastScale = (species) => {
  const rows = [
    ...Object.values(BEASTS),
    ...Object.values(DEEPLESS_FOURTH_LAYER_BEASTS),
    ...Object.values(DEEP_BEASTS),
    DEEP_SHADOW,
  ];
  const scales = rows.filter((row) => beastModel(row) === species).map((row) => row.scale);
  if (scales.length === 0) throw new Error(`No beast row stands on the ${species} model`);
  return Math.max(...scales);
};

const riggedDeliveries = FRONTIER_BEAST_SPECIES.map((species) => ({
  species,
  spec: RIGGED_BEAST_SPECS[species],
  maxScale: largestBeastScale(species),
}));

it("keeps one rigged delivery per catalogued beast, no static beast and no .blend sculpt", () => {
  const staticModels = readdirSync(new URL("../../public/models/frontier/", import.meta.url));
  const riggedModels = readdirSync(new URL("../../public/models/frontier/rigged/", import.meta.url), {
    recursive: true,
  });
  const sources = readdirSync(new URL("../../asset-sources/frontier-beasts/refined/", import.meta.url));
  expect(staticModels.filter((name) => /^beast-.*\.glb$/.test(name))).toEqual([]);
  expect(riggedModels.filter((name) => name.endsWith(".glb")).sort()).toEqual(
    FRONTIER_BEAST_SPECIES.map((species) => basename(FRONTIER_BEASTS[species].path)).sort(),
  );
  expect(sources.filter((name) => name.endsWith(".blend"))).toEqual([]);
});

it("keeps one to three attack takes on each caster", async () => {
  const io = await createModelIO();
  for (const { spec } of nonEmpty(riggedDeliveries.filter(({ spec }) => spec.attack.kind === "spell"))) {
    const root = (await io.read(fileURLToPath(new URL(`../../public${spec.path}`, import.meta.url)))).getRoot();
    const takes = root.listAnimations().filter((clip) => /^attack(_\d+)?$/.test(clip.getName()));
    expect(takes.length, spec.species).toBeGreaterThan(0);
    expect(takes.length, spec.species).toBeLessThanOrEqual(3);
  }
});

for (const { species, spec, maxScale } of riggedDeliveries) {
  it(`${spec.path} (${species}): rigged beast carries skeleton, clips, VFX bones, textures and fits the hex`, async () => {
    const modelPath = fileURLToPath(new URL(`../../public${spec.path}`, import.meta.url));
    const io = await createModelIO();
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
