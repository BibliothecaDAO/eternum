import { InstancedBufferAttribute, InstancedMesh, Mesh, type BufferGeometry, type Material } from "three";
import { StorageInstancedBufferAttribute } from "three/webgpu";

/**
 * Keep native WebGPU transforms out of per-draw uniform uploads.
 * Ordinary instance matrices below the uniform limit are uploaded at full
 * capacity on every draw. Storage attributes upload only when needsUpdate is
 * set and honor dirty ranges. WebGL keeps its native instance attributes:
 * three's storage-matrix fallback does not render correctly on that backend.
 */
export function createInstancedMesh<G extends BufferGeometry, M extends Material | Material[]>(
  geometry: G,
  material: M,
  capacity: number,
  { coloured = false }: { coloured?: boolean } = {},
): InstancedMesh<G, M> {
  const mesh = new InstancedMesh(geometry, material, capacity);
  if (coloured) giveInstanceColours(mesh);
  giveMorphWeights(mesh);
  initializeHiddenInstances(mesh);
  const beforeRender = mesh.onBeforeRender;
  // onBeforeRender runs before shader compilation too. Resolve the actual
  // renderer here so labs, fallback startup and gameplay use the same policy.
  mesh.onBeforeRender = function (renderer, ...args) {
    const backend = (renderer as unknown as { backend?: { isWebGPUBackend?: boolean } }).backend;
    if (backend?.isWebGPUBackend) {
      const matrices = new StorageInstancedBufferAttribute(mesh.instanceMatrix.array, 16);
      matrices.name = mesh.instanceMatrix.name;
      mesh.instanceMatrix = matrices;
    }
    mesh.onBeforeRender = beforeRender;
    beforeRender.call(this, renderer, ...args);
  };
  return mesh;
}

export function giveInstanceColours(mesh: InstancedMesh): void {
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
}

function giveMorphWeights(mesh: InstancedMesh): void {
  const rest = new Mesh(mesh.geometry);
  if (!rest.morphTargetInfluences) return;
  for (let slot = 0; slot < mesh.count; slot++) mesh.setMorphAt(slot, rest);
  mesh.morphTexture!.needsUpdate = true;
}

/** Bind followers to the source's final backend attribute before either mesh first draws. */
export function createInstancedMeshWithSharedMatrices<G extends BufferGeometry, M extends Material | Material[]>(
  geometry: G,
  material: M,
  source: InstancedMesh,
): InstancedMesh<G, M> {
  const mesh = new InstancedMesh(geometry, material, source.instanceMatrix.count);
  mesh.instanceMatrix = source.instanceMatrix;
  mesh.count = source.count;
  const beforeRender = mesh.onBeforeRender;
  mesh.onBeforeRender = function (renderer, ...args) {
    // The source may replace its attribute for native WebGPU on its first preparation.
    // Prepare it first even if this follower is compiled or rendered ahead of it.
    source.onBeforeRender.call(source, renderer, ...args);
    mesh.instanceMatrix = source.instanceMatrix;
    mesh.onBeforeRender = beforeRender;
    beforeRender.call(this, renderer, ...args);
  };
  return mesh;
}

function initializeHiddenInstances(mesh: InstancedMesh): void {
  // Sparse pools draw through their highest occupied slot. Three initializes
  // unused slots to identity, which would draw phantom models at world origin.
  const matrices = mesh.instanceMatrix.array;
  matrices.fill(0);
  for (let slot = 0; slot < mesh.instanceMatrix.count; slot++) {
    matrices[slot * 16 + 15] = 1;
  }
}
