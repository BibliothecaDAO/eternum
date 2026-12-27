import { readdirSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { it, expect } from "vitest";
import { LARGEST_BEAST_SCALE } from "@bibliothecadao/eternum";
import { FRONTIER_BEASTS, FRONTIER_BEAST_SPECIES } from "../../src/three/structures/frontier-beast";
import { RIGGED_BEAST_SPECS } from "../../src/three/structures/rigged-beasts";
import { readSkinnedIdleGeometry } from "../frontier/verify-beast-placement.mjs";
import { createModelIO } from "../lib/model-io.mjs";
import { nonEmpty } from "../../src/testing/non-empty";

const NEXT_TILE_CENTRE = Math.sqrt(3);
const ARMY_HALF_WIDTH = 0.4;

const riggedDeliveries = FRONTIER_BEAST_SPECIES.map((species) => ({
  species,
  spec: RIGGED_BEAST_SPECS[species],
}));

it("keeps one rigged delivery per catalogued beast, no static beast and no .blend sculpt", () => {
  const staticModels = readdirSync(new URL("../../public/models/frontier/", import.meta.url));
  const riggedModels = readdirSync(new URL("../../public/models/frontier/rigged/", import.meta.url));
  const sources = readdirSync(new URL("../../asset-sources/frontier-beasts/refined/", import.meta.url));
  expect(staticModels.filter((name) => /^beast-.*\.glb$/.test(name))).toEqual([]);
  expect(riggedModels.filter((name) => name.endsWith(".glb")).sort()).toEqual(
    Object.values(FRONTIER_BEASTS)
      .filter(({ path }) => path.includes("/rigged/"))
      .map(({ path }) => basename(path))
      .sort(),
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

for (const { species, spec } of riggedDeliveries) {
  it(`${spec.path} (${species}): rigged beast carries skeleton, clips, VFX bones, textures and never reaches an army next door`, async () => {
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
    if ("bone" in spec.attack) expect(nodeNames.has(spec.attack.bone)).toBe(true);
    if (spec.aura) expect(nodeNames.has(spec.aura.bone)).toBe(true);

    const { vertices } = await readSkinnedIdleGeometry(modelPath);
    expect(vertices.length).toBeGreaterThan(0);
    const maxY = Math.max(...vertices.map(([, y]) => y));
    expect(spec.idleHeight).toBeCloseTo(maxY, 2);
    const effectiveScale = LARGEST_BEAST_SCALE * spec.fitScale;
    const ahead = spec.aloft?.ahead ?? 0;
    const reach = Math.max(...vertices.map(([x, , z]) => Math.hypot(x * effectiveScale, z * effectiveScale + ahead)));
    expect(reach).toBeLessThanOrEqual(NEXT_TILE_CENTRE - ARMY_HALF_WIDTH);
  });
}
