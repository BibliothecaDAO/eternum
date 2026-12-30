import { AdditiveBlending, Mesh, PlaneGeometry } from "three";
import { smoothstep, uv, vec2 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { tint } from "@/three/utils/tint";

export function castGlow(hex: string, reach: number, power: number): Mesh {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  const near = smoothstep(0.5, 0, uv().sub(vec2(0.5)).length());
  material.colorNode = tint(hex, power);
  material.opacityNode = near.mul(near);
  const glow = new Mesh(new PlaneGeometry(reach * 2, reach * 2), material);
  glow.rotation.x = -Math.PI / 2;
  return glow;
}
