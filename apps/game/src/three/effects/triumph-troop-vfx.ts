import type { AspectId } from "@bibliothecadao/types";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, PointsMaterial, type Object3D } from "three";

export const TRIUMPH_TROOP_VFX_DURATION_SECONDS = 2.6;
const SPARK_COUNT = 10;

type TriumphVfxListener = (aspectId: AspectId) => void;

const listeners = new Set<TriumphVfxListener>();

export function triggerTriumphTroopVfx(aspectId: AspectId): void {
  for (const listener of listeners) listener(aspectId);
}

export function subscribeTriumphTroopVfx(listener: TriumphVfxListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface TroopTriumphEffect {
  readonly points: Points;
  readonly baseColor: Color;
  readonly glowColor: Color;
  readonly tempColor: Color;
  readonly speeds: Float32Array;
  readonly radii: Float32Array;
  readonly angles: Float32Array;
  elapsed: number;
}

export function createTroopTriumphEffect(
  parent: Object3D,
  baseColorHex: string,
  aspectColorHex: string,
): TroopTriumphEffect {
  const positions = new Float32Array(SPARK_COUNT * 3);
  const speeds = new Float32Array(SPARK_COUNT);
  const radii = new Float32Array(SPARK_COUNT);
  const angles = new Float32Array(SPARK_COUNT);
  for (let i = 0; i < SPARK_COUNT; i += 1) {
    const angle = (i / SPARK_COUNT) * Math.PI * 2;
    const radius = 0.22 + (i % 3) * 0.08;
    angles[i] = angle;
    radii[i] = radius;
    speeds[i] = 0.55 + (i % 4) * 0.16;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 0.25 + (i % 5) * 0.18;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  const glowColor = new Color(aspectColorHex).lerp(new Color(0xffffff), 0.35);
  const material = new PointsMaterial({
    color: glowColor,
    size: 0.22,
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new Points(geometry, material);
  points.name = "triumph-troop-sparks";
  points.frustumCulled = false;
  parent.add(points);
  return {
    points,
    baseColor: new Color(baseColorHex),
    glowColor,
    tempColor: new Color(baseColorHex),
    speeds,
    radii,
    angles,
    elapsed: 0,
  };
}

export function stepTroopTriumphEffect(
  effect: TroopTriumphEffect,
  deltaSeconds: number,
): {
  done: boolean;
  tint: Color;
} {
  effect.elapsed += deltaSeconds;
  const progress = Math.min(1, effect.elapsed / TRIUMPH_TROOP_VFX_DURATION_SECONDS);
  const envelope = Math.sin(progress * Math.PI);
  const posAttr = effect.points.geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < SPARK_COUNT; i += 1) {
    const angle = effect.angles[i]! + effect.elapsed * 1.4;
    const radius = effect.radii[i]! * (0.9 + 0.25 * envelope);
    const y = 0.2 + ((effect.elapsed * effect.speeds[i]! + i * 0.17) % 1.35);
    posAttr.setXYZ(i, Math.cos(angle) * radius, y, Math.sin(angle) * radius);
  }
  posAttr.needsUpdate = true;
  const material = effect.points.material as PointsMaterial;
  material.opacity = 0.9 * envelope;
  effect.tempColor.copy(effect.baseColor).lerp(effect.glowColor, 0.55 * envelope);
  return { done: progress >= 1, tint: effect.tempColor };
}

export function disposeTroopTriumphEffect(effect: TroopTriumphEffect): void {
  effect.points.removeFromParent();
  effect.points.geometry.dispose();
  (effect.points.material as PointsMaterial).dispose();
}
