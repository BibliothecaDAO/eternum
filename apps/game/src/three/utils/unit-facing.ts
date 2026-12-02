export interface HorizontalPoint {
  readonly x: number;
  readonly z: number;
}

const MIN_DIRECTION_SQ = 1e-6;

export function worldYawFromDirection(dx: number, dz: number, fallbackYaw = 0): number {
  return dx * dx + dz * dz > MIN_DIRECTION_SQ ? Math.atan2(dx, dz) : fallbackYaw;
}

export function worldYawBetween(from: HorizontalPoint, to: HorizontalPoint, fallbackYaw = 0): number {
  return worldYawFromDirection(to.x - from.x, to.z - from.z, fallbackYaw);
}
