import { it, expect } from "vitest";
import { Mesh } from "three";
import { LARGEST_BEAST_SCALE, beastScale } from "@bibliothecadao/eternum";
import {
  DEEPLESS_FOURTH_LAYER_BEASTS,
  RESOURCE_PRECISION_BIGINT,
  StructureType,
  beastModel,
  beastsOfFamily,
} from "@bibliothecadao/types";
import { frontierBeast } from "../../src/three/structures/frontier-beast";
import { riggedBeastPlaceAt } from "../../src/three/structures/rigged-beasts";
import { RUIN_VARIANTS, createRuinKit } from "../../src/three/structures/ruin-kit";
import { nonEmpty } from "../../src/testing/non-empty";
import { measureBeastPlacement } from "../frontier/verify-beast-placement.mjs";

function extractRuinGeometry(variant) {
  const kit = createRuinKit(variant);
  const vertices = [];
  const triangles = [];
  kit.scene.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const position = child.geometry.getAttribute("position");
    const offset = vertices.length;
    for (let index = 0; index < position.count; index++) {
      vertices.push([position.getX(index), position.getY(index), position.getZ(index)]);
    }
    const indices = child.geometry.getIndex();
    const count = indices ? indices.count : position.count;
    for (let index = 0; index < count; index += 3) {
      triangles.push([0, 1, 2].map((corner) => offset + (indices ? indices.getX(index + corner) : index + corner)));
    }
    child.geometry.dispose();
    if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
    else child.material.dispose();
  });
  return { vertices, triangles };
}

for (const { layer: depth, name, ...row } of nonEmpty([...beastsOfFamily("ruin"), DEEPLESS_FOURTH_LAYER_BEASTS.ruin])) {
  const beast = beastModel(row);
  for (const variant of nonEmpty(RUIN_VARIANTS)) {
    for (const troops of [1_000n, 3_000n, 30_000n]) {
      it(`depth ${depth}: ${name} (${beast}) with ${troops} troops clears procedural ruin variant ${variant}`, async () => {
        const ruin = extractRuinGeometry(variant);
        const scale = beastScale(troops * RESOURCE_PRECISION_BIGINT);
        const place = riggedBeastPlaceAt(StructureType.Ruin, { beast, scale });
        const result = await measureBeastPlacement(beast, place.scale, ruin, place);
        console.log(JSON.stringify({ depth, variant, troops: Number(troops), ...result }));
        expect(result.masonryContacts).toBe(0);
      });
    }
  }
}

for (const family of ["herd", "band"]) {
  it(`${family} roaming beast fits its tile with no structure`, async () => {
    const { beast } = frontierBeast(0, family);
    const result = await measureBeastPlacement(beast, LARGEST_BEAST_SCALE);
    console.log(JSON.stringify({ family, ...result }));
    expect(result.fitsTile).toBe(true);
    expect(result.masonryContacts).toBe(0);
    expect(result.passed).toBe(true);
  });
}
