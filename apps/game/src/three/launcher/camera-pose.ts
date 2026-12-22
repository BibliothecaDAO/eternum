import { MathUtils, type PerspectiveCamera, Vector3 } from "three";

export interface CameraPose {
  target: readonly [x: number, y: number, z: number];
  distance: number;
  tilt: number;
  turn: number;
  fov: number;
}

const { degToRad, lerp } = MathUtils;
const lookedAt = new Vector3();

export function aimCamera(camera: PerspectiveCamera, { target, distance, tilt, turn, fov }: CameraPose): void {
  const flat = Math.sin(degToRad(tilt)) * distance;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(
    target[0] + Math.sin(degToRad(turn)) * flat,
    target[1] + Math.cos(degToRad(tilt)) * distance,
    target[2] + Math.cos(degToRad(turn)) * flat,
  );
  camera.lookAt(lookedAt.set(...target));
}

export const mixPose = (from: CameraPose, to: CameraPose, share: number): CameraPose => ({
  target: [
    lerp(from.target[0], to.target[0], share),
    lerp(from.target[1], to.target[1], share),
    lerp(from.target[2], to.target[2], share),
  ],
  distance: Math.exp(lerp(Math.log(from.distance), Math.log(to.distance), share)),
  tilt: lerp(from.tilt, to.tilt, share),
  turn: lerp(from.turn, to.turn, share),
  fov: lerp(from.fov, to.fov, share),
});
