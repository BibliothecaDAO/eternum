import { aspects } from "@bibliothecadao/types";
import { Box3, Matrix4, type Mesh } from "three";
import { expect, it } from "vitest";

import { builtHeight, HYPERSTRUCTURE_HEIGHT } from "@/three/structures/hyperstructure-design";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";

import { ASPECT_HYPERSTRUCTURE_SEEDS } from "./aspect-race-world";
import { createTowersToCome, type TowersToCome } from "./towers-to-come";

const APART = 10;
const stands = aspects.map(({ id }, index) => ({
  entityId: ASPECT_HYPERSTRUCTURE_SEEDS[id],
  matrix: new Matrix4().makeTranslation(index * APART, 0, 0),
}));
const running = aspects.map(() => ({ side: "others" as const, above: 0 }));

const meshesOf = ({ group }: TowersToCome) => group.children as Mesh[];
const trianglesDrawn = (shape: TowersToCome) =>
  meshesOf(shape).reduce((sum, { geometry }) => sum + Math.min(geometry.index!.count, geometry.drawRange.count) / 3, 0);

it("draws every finished tower whole in two draws, and nothing once no tower is to come", () => {
  const shape = createTowersToCome(stands);
  shape.show(running);
  const { min, max } = new Box3().setFromBufferAttribute(
    meshesOf(shape)[0]!.geometry.getAttribute("position") as never,
  );
  expect(meshesOf(shape)).toHaveLength(2);
  expect(max.y).toBeGreaterThan(HYPERSTRUCTURE_HEIGHT * 0.95);
  expect(max.x - min.x).toBeGreaterThan(APART * (aspects.length - 1));
  expect(trianglesDrawn(shape)).toBeGreaterThan(0);
  expect(trianglesDrawn(shape)).toBeLessThan(60_000);
  shape.show([]);
  expect(trianglesDrawn(shape)).toBe(0);
  shape.dispose();
});

const topOfTheStone = (progress: number): number => {
  const model = new HyperstructureModel(1);
  model.setMatrixAt(0, new Matrix4());
  model.setConstructionAt(0, { entityId: ASPECT_HYPERSTRUCTURE_SEEDS[4], progress, completed: false });
  const top = Math.max(
    ...model.instancedMeshes
      .filter(({ name }) => name.startsWith("course:"))
      .map((mesh) => {
        const stood = new Matrix4();
        mesh.getMatrixAt(0, stood);
        if (stood.determinant() === 0) return 0;
        mesh.geometry.computeBoundingBox();
        return mesh.geometry.boundingBox!.clone().applyMatrix4(stood).max.y;
      }),
  );
  model.dispose();
  return top;
};

it.each([20, 45, 77, 90])("starts the shape where the stone built at %s percent ends", (progress) => {
  expect(builtHeight(progress)).toBeCloseTo(topOfTheStone(progress), 1);
});
