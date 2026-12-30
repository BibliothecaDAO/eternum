import { DoubleSide, Vector3 } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { attribute, mix, normalView, positionViewDirection, reflect, smoothstep, step, uniform, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

const LIGHT = new Vector3(-0.45, 0.7, 0.85).normalize();
const SHINE_AT = 0.42;
const FULL_TONE = 0.62;

export interface MarkMetal {
  material: MeshBasicNodeMaterial;
  glow: { value: number };
}

const strip = (away: Node<"float">, wide: number): Node<"float"> => away.div(wide).pow(2).negate().exp();

export const markMetal = (dimmed: Node<"float">): MarkMetal => {
  const glow = uniform(0);
  const mirrored = reflect(positionViewDirection.negate(), normalView);
  const along = mirrored.x.mul(0.85).add(mirrored.y.mul(0.5)).sub(SHINE_AT);
  const shine = strip(along, 0.13).add(strip(along.add(0.42), 0.06).mul(0.55));
  const facing = normalView.z.clamp(0, 1);
  const tone = normalView
    .dot(vec3(...LIGHT.toArray()))
    .sub(LIGHT.z)
    .mul(0.46)
    .add(FULL_TONE)
    .add(shine.mul(0.34).mul(smoothstep(-0.1, 0.4, normalView.z)))
    .sub(facing.oneMinus().mul(0.17));
  const paint = attribute<"vec3">("paint", "vec3");
  const pale = mix(paint, vec3(1, 0.97, 0.88), 0.72);
  const inShade = mix(paint.mul(paint).mul(0.42), paint, tone.div(FULL_TONE).clamp(0, 1));
  const inLight = mix(
    paint,
    pale,
    tone
      .sub(FULL_TONE)
      .div(1 - FULL_TONE)
      .clamp(0, 1),
  );
  const fogLight = vec3(0.3, 0.13, 0.62)
    .mul(facing.oneMinus().pow(2))
    .mul(smoothstep(0.1, -0.7, normalView.y))
    .mul(0.45);
  const lit = mix(inShade, inLight, step(FULL_TONE, tone)).add(fogLight).add(glow.mul(pale).mul(0.75));
  const asleep = vec3(0.56, 0.44, 0.86).mul(
    lit
      .dot(vec3(0.3, 0.5, 0.2))
      .mul(0.8)
      .add(0.2),
  );
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, fog: false });
  material.colorNode = mix(lit, asleep, dimmed).clamp(0, 1).pow(2.2);
  return { material, glow };
};
