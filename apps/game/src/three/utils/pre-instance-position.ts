import type { InstancedMesh } from "three";
import { instancedMesh, positionLocal, subBuild } from "three/tsl";
import type { MeshBasicNodeMaterial } from "three/webgpu";

export function setupPreInstancePosition(
  positionNode: MeshBasicNodeMaterial["positionNode"],
  builder: Parameters<MeshBasicNodeMaterial["setupPosition"]>[0],
) {
  if (positionNode !== null) {
    positionLocal.assign(subBuild(positionNode, "POSITION", "vec3"));
  }
  const mesh = builder.object as Partial<InstancedMesh>;
  if (mesh.isInstancedMesh === true && mesh.instanceMatrix?.isInstancedBufferAttribute === true) {
    instancedMesh(mesh as InstancedMesh);
  }
  return positionLocal;
}
