import { aspects } from "@bibliothecadao/types";
import { type BufferAttribute, Matrix4, Mesh, Vector3 } from "three";
import { expect, it } from "vitest";

import { ASPECT_HYPERSTRUCTURE_SEEDS } from "@/three/race/race-towers";

import { HYPERSTRUCTURE_COURSES, HYPERSTRUCTURE_HEIGHT } from "./hyperstructure-design";
import { createHyperstructureKit, createHyperstructureKitInPieces } from "./hyperstructure-kit";
import { HyperstructureModel } from "./hyperstructure-model";
import { isProcgenMasonryMaterial } from "./procgen-masonry-material";
import { StandingTower } from "./standing-tower";

const matrix = new Matrix4().makeScale(1.2, 1.2, 1.2).setPosition(5, 1, 2);

const masonryIn = ({ group }: HyperstructureModel) => {
  const meshes: Mesh[] = [];
  group.traverseVisible((part) => {
    if (part instanceof Mesh && isProcgenMasonryMaterial(part.material)) meshes.push(part);
  });
  return meshes;
};

it.each(aspects.map(({ id }) => id))(
  "draws every stone of Faction %s's tower in one draw, at any height",
  async (id) => {
    const entityId = ASPECT_HYPERSTRUCTURE_SEEDS[id];
    const kit = await createHyperstructureKitInPieces(entityId, async () => {});
    expect(kit.scene.children.filter((child) => child.name.startsWith("course:"))).toHaveLength(HYPERSTRUCTURE_COURSES);
    const [joined, apart] = [new StandingTower(kit, { entityId, matrix }), new HyperstructureModel(1)];
    const mesh = masonryIn(joined)[0]!;
    apart.setCount(1);
    apart.setMatrixAt(0, matrix);
    for (const progress of [0, 40, 77, 100]) {
      const construction = { entityId, progress, completed: progress === 100 };
      joined.setConstructionAt(0, construction);
      apart.setConstructionAt(0, construction);
      const stones = masonryIn(apart).reduce((sum, { geometry }) => {
        return sum + (geometry.index?.count ?? geometry.getAttribute("position").count);
      }, 0);
      expect(masonryIn(joined)).toEqual([mesh]);
      expect(mesh.geometry.drawRange.count).toBe(stones);
    }
    const top = matrix.elements[13] + HYPERSTRUCTURE_HEIGHT * matrix.elements[5];
    expect(mesh.geometry.boundingBox!.max.y).toBeGreaterThan(top * 0.8);
    expect(mesh.geometry.boundingBox!.getCenter(new Vector3()).x).toBeCloseTo(5, 0);
    joined.dispose();
    apart.dispose();
  },
);

it("paints each stone in its own tower's tint", () => {
  const paintOf = (entityId: number) => {
    const tower = new StandingTower(createHyperstructureKit(), { entityId, matrix });
    return (masonryIn(tower)[0]!.geometry.getAttribute("color") as BufferAttribute).getX(0);
  };
  expect(paintOf(ASPECT_HYPERSTRUCTURE_SEEDS[1])).not.toBeCloseTo(paintOf(ASPECT_HYPERSTRUCTURE_SEEDS[4]));
});
