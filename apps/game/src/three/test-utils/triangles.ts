import type { BufferGeometry, Mesh, Object3D } from "three";

const geometryTriangles = (geometry: BufferGeometry) =>
  (geometry.index?.count ?? geometry.getAttribute("position").count) / 3;

const isGeometry = (subject: Object3D | BufferGeometry): subject is BufferGeometry =>
  (subject as BufferGeometry).isBufferGeometry === true;

export function trianglesOf(...subjects: Array<Object3D | BufferGeometry>): number {
  let triangles = 0;
  for (const subject of subjects) {
    if (isGeometry(subject)) {
      triangles += geometryTriangles(subject);
      continue;
    }
    subject.traverse((node) => {
      if ((node as Mesh).isMesh) triangles += geometryTriangles((node as Mesh).geometry);
    });
  }
  return triangles;
}
