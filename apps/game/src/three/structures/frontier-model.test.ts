import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import { describe, it, expect, vi } from "vitest";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Matrix4, InstancedMesh, Texture } from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { DEEP_BEASTS } from "@bibliothecadao/types";
import { FRONTIER_BEASTS, RIGGED_FRONTIER_BEAST_SPECIES, STATIC_FRONTIER_BEAST_SPECIES } from "./frontier-beast";
import { FrontierModel, frontierModelKind } from "./frontier-model";
import { trianglesOf } from "../test-utils/triangles";
import { nonEmpty } from "@/testing/non-empty";

function source() {
  const geometry = new BoxGeometry(0.5, 0.5, 0.5);
  const material = new MeshStandardMaterial({ map: new Texture(), normalMap: new Texture() });
  const scene = new Group();
  scene.add(new Mesh(geometry, material));
  return { gltf: { scene, animations: [] } as unknown as GLTF, geometry };
}

describe("Frontier effects on real instance placements", () => {
  it("shares a hundred ruin transforms with one layered volumetric mist batch and hides it when cleared", () => {
    const { gltf } = source();
    const model = new FrontierModel(gltf, 100, "ruin");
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
    model.dispose();
    model.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
  it("repaints every Deep beast in its own colours and leaves every other beast's own paint", () => {
    const deepModels = new Set<string>(Object.values(DEEP_BEASTS).map((row) => row.model));
    const repainted = STATIC_FRONTIER_BEAST_SPECIES.filter((species) => {
      const material = new FrontierModel(source().gltf, 1, species).instancedMeshes[0]
        .material as MeshStandardNodeMaterial;
      return material.colorNode !== null;
    });
    expect(new Set(repainted)).toEqual(deepModels);
  });
  it.each(STATIC_FRONTIER_BEAST_SPECIES.map((species) => [species, FRONTIER_BEASTS[species]] as const))(
    "renders %s in its rest pose with phoenix glow and embers, retaining paint, placements and cached geometry",
    (species, { path }) => {
      const { gltf, geometry } = source();
      const dispose = vi.fn();
      geometry.addEventListener("dispose", dispose);
      const kind = frontierModelKind(path)!;
      expect(kind).toBe(species);
      const model = new FrontierModel(gltf, 10, kind);
      const mesh = model.instancedMeshes[0];
      expect(mesh.geometry).not.toBe(geometry);
      expect((mesh.material as MeshStandardMaterial).map).not.toBeNull();
      expect((mesh.material as MeshStandardMaterial).normalMap).not.toBeNull();
      expect(mesh.geometry.getAttribute("beastMotion")).toBeUndefined();
      expect(mesh.geometry.getAttribute("beastIdle")).toBeUndefined();
      const material = mesh.material as MeshStandardNodeMaterial;
      expect(material.positionNode).toBeNull();
      expect(material.emissiveNode).not.toBeNull();
      const embers = model.group.getObjectByName("Beast phoenix embers") as InstancedMesh;
      expect(embers).toBeInstanceOf(InstancedMesh);
      expect(embers.instanceMatrix).toBe(mesh.instanceMatrix);
      expect(trianglesOf(embers.geometry)).toBe(20);
      model.setLayerAt(3, 2);
      expect(mesh.geometry.getAttribute("beastLayer").getX(3)).toBe(2);
      expect(embers.geometry.getAttribute("beastLayer")).toBe(mesh.geometry.getAttribute("beastLayer"));
      model.setCount(4);
      expect(embers.count).toBe(4);
      const matrix = new Matrix4().makeTranslation(9, 2, 8);
      model.setMatrixAt(3, matrix);
      const actual = new Matrix4();
      mesh.getMatrixAt(3, actual);
      expect(actual.elements).toEqual(matrix.elements);
      const materialDispose = vi.fn();
      const emberDispose = vi.fn();
      material.addEventListener("dispose", materialDispose);
      embers.geometry.addEventListener("dispose", emberDispose);
      model.dispose();
      model.dispose();
      expect(materialDispose).toHaveBeenCalledTimes(1);
      expect(emberDispose).toHaveBeenCalledTimes(1);
      expect(dispose).not.toHaveBeenCalled();
    },
  );
  it("classifies each static beast by its species and no rigged beast as a static FrontierModel", () => {
    for (const species of nonEmpty(STATIC_FRONTIER_BEAST_SPECIES))
      expect(frontierModelKind(FRONTIER_BEASTS[species].path), species).toBe(species);
    for (const species of nonEmpty(RIGGED_FRONTIER_BEAST_SPECIES))
      expect(frontierModelKind(FRONTIER_BEASTS[species].path), species).toBeUndefined();
  });
});
