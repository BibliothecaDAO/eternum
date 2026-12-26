import type { PerspectiveCamera } from "three";

export interface Pose {
  target: readonly [x: number, y: number, z: number];
  distance: number;
  tilt: number;
  turn: number;
  fov: number;
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

export function setCameraToPose(camera: PerspectiveCamera, pose: Pose): void {
  const [x, y, z] = pose.target;
  const flat = Math.sin(radians(pose.tilt)) * pose.distance;
  if (camera.fov !== pose.fov) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(
    x + Math.sin(radians(pose.turn)) * flat,
    y + Math.cos(radians(pose.tilt)) * pose.distance,
    z + Math.cos(radians(pose.turn)) * flat,
  );
  camera.lookAt(x, y, z);
}
