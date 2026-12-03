import { Vector2, Vector3 } from "three";
import { float, mx_noise_float, positionWorld, smoothstep, uniform, vec3 } from "three/tsl";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { ENDGAME_SEQUENCE, type endgameFrame } from "./sequence";
import type { EndgameHex, EndgamePlan } from "./plan";

const endgameOrigins = [uniform(new Vector3()), uniform(new Vector3())];
export const endgameClock = uniform(0);
export const endgameReach = uniform(0);
export const endgameSettle = uniform(0);
const active = uniform(0);
const sparedCentre = uniform(new Vector2());
let sparedHex: EndgameHex | null = null;
const hasSparedHex = uniform(0);
const FRONT_RAMP = 0.9;
const relative = positionWorld.xz.sub(sparedCentre).abs();
const hexDistance = relative.x.max(relative.x.mul(0.5).add(relative.y.mul(Math.sqrt(3) / 2)));
export const endgameAllowed = float(1).sub(
  float(1)
    .sub(smoothstep(0.85, 0.87, hexDistance))
    .mul(hasSparedHex),
);
export const endgameNoise = mx_noise_float(
  vec3(positionWorld.x.mul(0.38), positionWorld.z.mul(0.38), endgameClock.mul(0.14)),
)
  .mul(0.5)
  .add(0.5)
  .toVar();
const distance = positionWorld.sub(endgameOrigins[0]).length().min(positionWorld.sub(endgameOrigins[1]).length());
export const endgameBoundary = distance.add(endgameNoise.sub(0.5).mul(ENDGAME_SEQUENCE.turbulence));
export const endgameCovered = coveredBy(endgameReach);
export const endgameShadow = coveredBy(endgameReach.add(ENDGAME_SEQUENCE.shadowLead));
export const endgameDome = uniform(0);

function coveredBy(reach: Parameters<typeof smoothstep>[2]) {
  return endgameSettle
    .greaterThanEqual(1)
    .select(float(1), smoothstep(endgameBoundary.sub(FRONT_RAMP), endgameBoundary.add(FRONT_RAMP), reach))
    .mul(active)
    .mul(endgameAllowed);
}

export function isWhollyUnderEndgameMist(ground: Vector3, hex: EndgameHex): boolean {
  if (active.value === 0) return false;
  if (sparedHex && sparedHex.col === hex.col && sparedHex.row === hex.row) return false;
  if (endgameSettle.value >= 1) return true;
  const nearest = Math.min(...endgameOrigins.map(({ value }) => value.distanceTo(ground)));
  return nearest + ENDGAME_SEQUENCE.turbulence / 2 + FRONT_RAMP <= endgameReach.value;
}

export function configureEndgameField(
  plan: EndgamePlan,
  frame: ReturnType<typeof endgameFrame>,
  origins: readonly Vector3[],
): void {
  endgameOrigins.forEach((node, i) => node.value.copy(origins[i] ?? origins[0]));
  endgameReach.value = frame.spread * plan.maximumReach;
  endgameClock.value = frame.seconds;
  endgameSettle.value = frame.settle;
  active.value = frame.spread > 0 ? 1 : 0;
  hasSparedHex.value = plan.sparedHex ? 1 : 0;
  sparedHex = plan.sparedHex;
  if (plan.sparedHex) {
    const p = terrainHexToWorld(plan.sparedHex.col, plan.sparedHex.row);
    sparedCentre.value.set(p.x, p.z);
  }
  endgameDome.value = plan.sparedHex ? domeRaised(frame) : 0;
}

function domeRaised(frame: ReturnType<typeof endgameFrame>): number {
  if (frame.spread === 0) return 0;
  if (frame.settle > 0) return 1;
  const { x, y } = sparedCentre.value;
  const nearest = Math.min(...endgameOrigins.map(({ value }) => Math.hypot(value.x - x, value.z - y)));
  const arrival = nearest - ENDGAME_SEQUENCE.domeRadius - ENDGAME_SEQUENCE.turbulence / 2;
  const frontReach = endgameReach.value + ENDGAME_SEQUENCE.domeLead;
  return Math.min(1, Math.max(0, (frontReach - arrival + FRONT_RAMP) / (2 * FRONT_RAMP)));
}

export function resetEndgameField(): void {
  active.value = 0;
  endgameReach.value = 0;
  endgameClock.value = 0;
  endgameSettle.value = 0;
  hasSparedHex.value = 0;
  endgameDome.value = 0;
  sparedHex = null;
}
