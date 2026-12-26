import type { PerspectiveCamera } from "three";

export interface Pose {
  target: readonly [x: number, y: number, z: number];
  distance: number;
  tilt: number;
  turn: number;
  fov: number;
}

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const between = (from: number, to: number, share: number): number => from + (to - from) * share;
export const eased = (share: number): number => (share < 0.5 ? 4 * share ** 3 : 1 - (-2 * share + 2) ** 3 / 2);

export const poseBetween = (from: Pose, to: Pose, share: number): Pose => ({
  target: [
    between(from.target[0], to.target[0], share),
    between(from.target[1], to.target[1], share),
    between(from.target[2], to.target[2], share),
  ],
  distance: Math.exp(between(Math.log(from.distance), Math.log(to.distance), share)),
  tilt: between(from.tilt, to.tilt, share),
  turn: between(from.turn, to.turn, share),
  fov: between(from.fov, to.fov, share),
});

export const wideEnough = (
  { fov, ...pose }: Pose,
  seenWhole: number,
  { width, height }: { width: number; height: number },
): Pose => {
  const widen = Math.max(1, (seenWhole * height) / width);
  return { ...pose, fov: (Math.atan(Math.tan((fov * Math.PI) / 360) * widen) * 360) / Math.PI };
};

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
