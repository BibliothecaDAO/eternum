import { LOCAL_CAMERA_ZOOM } from "@/three/constants/rendering";
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import type { Vector3 } from "three";
import { HEX_HORIZONTAL_SPACING, HEX_VERTICAL_SPACING, latticeToWorld } from "@/three/utils/hex-lattice";

export const localCameraMaxDistance = ({
  plotRadius,
  aspect,
  fovDegrees,
}: {
  /** The castle's reach in rings of plots around the castle (buildableRadius). */
  plotRadius: number;
  /** The screen's width over its height. */
  aspect: number;
  /** The camera's vertical field of view. */
  fovDegrees: number;
}): number => {
  const slope = Math.tan((fovDegrees * Math.PI) / 360);
  const pitch = LOCAL_CAMERA_ZOOM.pitchRadians;
  const halfWidth = (plotRadius + 0.65) * HEX_HORIZONTAL_SPACING;
  const front = plotRadius * HEX_VERTICAL_SPACING + 1.25;
  const fitAcross = halfWidth / (aspect * slope);
  const fitFront = front * (Math.cos(pitch) + Math.sin(pitch) / slope);
  return Math.max(LOCAL_CAMERA_ZOOM.minDistance, 1.25 * Math.max(fitAcross, fitFront));
};

const castle = latticeToWorld(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);

function ringsFromCastle(point: Vector3) {
  const x = Math.abs(point.x - castle.x) / HEX_HORIZONTAL_SPACING;
  const z = Math.abs(point.z - castle.z) / HEX_VERTICAL_SPACING;
  return Math.max(z, x + z / 2);
}

export function holdRealmPan(
  position: Vector3,
  target: Vector3,
  previous: Vector3,
  rings: number,
  view: { aspect: number; fov: number },
) {
  const pitch = LOCAL_CAMERA_ZOOM.pitchRadians;
  const slope = Math.tan((view.fov * Math.PI) / 360);
  const height = position.distanceTo(target) * slope;
  const across = (height * view.aspect) / HEX_HORIZONTAL_SPACING;
  const front = height / (Math.sin(pitch) + Math.cos(pitch) * slope) / HEX_VERTICAL_SPACING;
  const radius = rings + Math.min(2, 0.35 + Math.min(across, front) * 0.7);
  const wanted = ringsFromCastle(target);
  const last = ringsFromCastle(previous);
  const easeFrom = radius - 0.4;
  if (wanted > radius || (wanted > easeFrom && wanted > last)) {
    const from = Math.min(radius, Math.max(easeFrom, last));
    const remaining = radius - from;
    const reach = radius - remaining * Math.exp(-(wanted - from) / 0.4);
    const correction = reach / wanted - 1;
    const dx = (target.x - castle.x) * correction;
    const dz = (target.z - castle.z) * correction;
    target.x += dx;
    target.z += dz;
    position.x += dx;
    position.z += dz;
  }
  previous.copy(target);
}
