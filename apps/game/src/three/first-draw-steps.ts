import { InstancedMesh, Mesh, type Material, type Object3D } from "three";
import type { NodeMaterial } from "three/webgpu";

const drawnPrograms = new WeakMap<Object3D, Set<string>>();

const waiting = new WeakSet<Object3D>();

export function hideUntilPlay(object: Object3D): void {
  object.visible = false;
  waiting.add(object);
}

export function setLayerVisible(object: Object3D, visible: boolean): void {
  if (visible) waiting.delete(object);
  object.visible = visible;
}

async function drawWithEmptyLayers(scene: Object3D, draw: () => Promise<boolean>): Promise<boolean> {
  const hidden: Object3D[] = [];
  scene.traverse((object) => {
    if (waiting.has(object) && !object.visible) hidden.push(object);
  });
  for (const object of hidden) object.visible = true;
  let drawn = false;
  try {
    drawn = await draw();
    return drawn;
  } finally {
    for (const object of hidden) {
      if (waiting.has(object)) object.visible = false;
      if (drawn) waiting.delete(object);
    }
  }
}

export async function drawFirstTimeInSteps(
  scene: Object3D,
  drawFrame: (share: number) => Promise<boolean>,
): Promise<void> {
  const drawn = drawnPrograms.get(scene) ?? new Set<string>();
  drawnPrograms.set(scene, drawn);
  const kinds = [...shadowCastersByProgram(scene)].filter(([program]) => !drawn.has(program));
  const steps = kinds.map(([program, casters]) => ({ program, show: hideByLayers(casters) }));
  const cullAgain = steps.length > 0 ? drawOutOfViewToo(scene) : () => {};
  try {
    const frames = steps.length + 1;
    let wasDrawn = await drawWithEmptyLayers(scene, () => drawFrame(1 / frames));
    for (const [index, { program, show }] of steps.entries()) {
      if (!wasDrawn) return;
      show();
      wasDrawn = await drawFrame((index + 2) / frames);
      if (wasDrawn) drawn.add(program);
    }
  } finally {
    steps.forEach(({ show }) => show());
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
