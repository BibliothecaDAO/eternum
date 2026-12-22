import {
  BoxGeometry,
  EventDispatcher,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Bone,
  Scene,
  ShadowMaterial,
  Skeleton,
  SkinnedMesh,
} from "three";
import RenderObject from "three/src/renderers/common/RenderObject.js";
import { describe, expect, it, vi } from "vitest";

import { releaseDrawnObject } from "./release-drawn-object";

const shadowMaterial = new ShadowMaterial();

/**
 * What three's WebGPU renderer keeps for each mesh it draws: a render object for its own material and one for the
 * shadow pass, each listening for the mesh's disposal. The constructor reads only cache keys from its renderer.
 */
function drawn(mesh: Mesh): RenderObject[] {
  const nodes = { getCacheKey: () => 0, getCustomProgramCacheKey: () => "" };
  const geometries = { deleteNodeAttributes: vi.fn(), deleteVertexState: vi.fn() };
  const pass = (material: unknown, sourceMaterial: unknown) => {
    const renderer = { contextNode: { id: 0, version: 0 }, _currentSourceMaterial: sourceMaterial };
    const renderObject = new RenderObject(
      nodes,
      geometries,
      renderer,
      mesh,
      material,
      new Scene(),
      new PerspectiveCamera(),
      new EventDispatcher(),
      {},
      null,
    );
    renderObject.onDispose = vi.fn();
    return renderObject;
  };
  return [pass(mesh.material, null), pass(shadowMaterial, mesh.material)];
}

describe("releaseDrawnObject", () => {
  const material = new MeshBasicMaterial();
  const page = () => {
    const group = new Group();
    const meshes = [new Mesh(new BoxGeometry(), material), new Mesh(new BoxGeometry(), material)];
    group.add(...meshes);
    return { group, renderObjects: meshes.flatMap(drawn) };
  };
  const held = (renderObject: RenderObject) =>
    material.hasEventListener("dispose", renderObject.onMaterialDispose) ||
    shadowMaterial.hasEventListener("dispose", renderObject.onMaterialDispose);

  it("frees the render objects of every mesh it releases, in both passes, while their materials live on, which disposing the geometries alone does not", () => {
    const { group, renderObjects } = page();
    group.traverse((object) => (object instanceof Mesh ? object.geometry.dispose() : undefined));
    expect(renderObjects.map(held)).toEqual([true, true, true, true]);
    releaseDrawnObject(group);
    expect(renderObjects).toHaveLength(4);
    for (const renderObject of renderObjects) {
      expect(renderObject.onDispose).toHaveBeenCalledOnce();
      expect(held(renderObject)).toBe(false);
    }
  });

  it("frees the bones a skinned figure uploaded, so an army that left keeps nothing on the graphics card", () => {
    const figure = new SkinnedMesh(new BoxGeometry(), material);
    figure.bind(new Skeleton([new Bone()]));
    figure.skeleton.computeBoneTexture();
    const freed = vi.fn();
    figure.skeleton.boneTexture!.addEventListener("dispose", freed);

    releaseDrawnObject(new Group().add(figure));

    expect(freed).toHaveBeenCalledOnce();
    expect(figure.skeleton.boneTexture).toBeNull();
  });
});
