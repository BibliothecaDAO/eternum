import { InstancedMesh, Mesh, type Material, type Object3D } from "three";
import type { NodeMaterial } from "three/webgpu";

export async function drawFirstTimeInSteps(
  scene: Object3D,
  drawFrame: (share: number) => Promise<boolean>,
): Promise<void> {
  const steps = [...shadowCastersByProgram(scene).values()].map(hideByLayers);
  const cullAgain = drawOutOfViewToo(scene);
  try {
    const frames = steps.length + 1;
    let drawn = await drawFrame(1 / frames);
    for (const [index, show] of steps.entries()) {
      if (!drawn) return;
      show();
      drawn = await drawFrame((index + 2) / frames);
    }
  } finally {
    steps.forEach((show) => show());
    cullAgain();
  }
}

function drawOutOfViewToo(scene: Object3D): () => void {
  const culled: Object3D[] = [];
  scene.traverse((object) => {
    if (object.frustumCulled) culled.push(object);
  });
  culled.forEach((object) => (object.frustumCulled = false));
  return () => culled.forEach((object) => (object.frustumCulled = true));
}

function shadowCastersByProgram(scene: Object3D): Map<string, Mesh[]> {
  const casters = new Map<string, Mesh[]>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh) || !object.castShadow) return;
    const program = programInputsOf(object);
    casters.set(program, [...(casters.get(program) ?? []), object]);
  });
  return casters;
}

function programInputsOf(mesh: Mesh): string {
  const instances = mesh instanceof InstancedMesh ? ["instanced", mesh.instanceColor !== null] : [];
  const materials = [mesh.material].flat().map(shadowProgramInputsOf);
  return [mesh.type, ...instances, ...materials, ...Object.keys(mesh.geometry.attributes).sort()].join();
}

function shadowProgramInputsOf(material: Material): string {
  const { positionNode, castShadowPositionNode, maskNode } = material as Partial<NodeMaterial>;
  const cutsHoles = material.transparent || material.alphaTest > 0 || material.alphaHash || Boolean(maskNode);
  return positionNode || castShadowPositionNode || cutsHoles ? material.uuid : "plain";
}

function hideByLayers(meshes: readonly Mesh[]): () => void {
  const hidden = meshes.map((mesh) => ({ mesh, layers: mesh.layers.mask }));
  meshes.forEach((mesh) => mesh.layers.disableAll());
  return () => hidden.splice(0).forEach(({ mesh, layers }) => (mesh.layers.mask = layers));
}
