import { describe, it, expect, vi } from "vitest";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Matrix4, InstancedMesh, Texture } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { RuinModel } from "./ruin-model";
import { trianglesOf } from "../test-utils/triangles";

function source() {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const material = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture() });
  const scene = new Group();
  scene.add(new Mesh(geometry, material));
  return { gltf: { scene, animations: [] } as unknown as GLTF, geometry };
}

describe("Fallen Realm ruin on real instance placements", () => {
  it("shares a hundred ruin transforms with one layered volumetric mist batch and hides it when cleared", () => {
    const { gltf, geometry } = source();
    const model = new RuinModel(gltf, 100);
    const mist = model.group.getObjectByName("Ruin ground mist") as InstancedMesh;
    const placement = new Matrix4().makeTranslation(7, 2, 4);
    model.setMatrixAt(9, placement);
    model.setCount(100);
    expect(mist.count).toBe(100);
    expect(mist.instanceMatrix).toBe(model.instancedMeshes[0].instanceMatrix);
    const actual = new Matrix4();
    mist.getMatrixAt(9, actual);
    expect(actual.elements).toEqual(placement.elements);
    expect(trianglesOf(mist.geometry)).toBe(36);
    model.setCount(0);
    expect(mist.count).toBe(0);
    const dispose = vi.fn();
    mist.geometry.addEventListener("dispose", dispose);
    const disposeMasonry = vi.fn();
    geometry.addEventListener("dispose", disposeMasonry);
    model.dispose();
    model.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(disposeMasonry).toHaveBeenCalledTimes(1);
  });
});
