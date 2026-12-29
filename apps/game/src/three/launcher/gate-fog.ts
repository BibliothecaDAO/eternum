import { DoubleSide, Mesh, PlaneGeometry, type Texture } from "three";
import { abs, float, max, mix, positionGeometry, sin, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { cloudAt, cloudNoise, cloudShade } from "@/three/thick-cloud";

import { dispelled } from "./fog-dispel";

export interface FogBox {
  wide: number;
  tall: number;
}

interface FogLook extends FogBox {
  scale: number;
  glow: number;
  dim?: number;
  returnsFromTheFoot?: boolean;
}

export interface Fog {
  mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  cleared: { value: number };
  returned: { value: number };
}

export const fogSeconds = uniform(9);

export const raiseFog = (
  shape: Texture,
  { wide, tall, scale, glow, dim = 1, returnsFromTheFoot = false }: FogLook,
): Fog => {
  const [cleared, returned] = [uniform(0), uniform(1)];
  const at = positionGeometry.xy;
  const drifting = at
    .mul(scale)
    .add(vec2(3.1, 2))
    .sub(vec2(0, fogSeconds.mul(0.1)))
    .toVar();
  const cloud = cloudAt(drifting, fogSeconds);
  const { thick, folds } = cloud;
  const { catches, shade } = cloudShade(at, cloud, {
    raised: 0.95,
    warmth: 0.13,
    heart: { narrow: 4.2, strength: glow * 0.34 + 0.05 },
  });

  const comesAt = returnsFromTheFoot
    ? at.y
        .div(tall)
        .add(0.5)
        .mul(0.95)
        .add(smoothstep(0.62, 0.3, at.length()).mul(0.1))
    : float(0);
  const here = smoothstep(
    comesAt.sub(0.06),
    comesAt.add(0.3),
    returned.mul(1.45).sub(folds.x.sub(0.5).mul(0.9)).sub(0.05),
  ).toVar();
  const spot = at
    .div(here.oneMinus().mul(0.3).add(1))
    .add(folds.sub(0.5).mul(0.16))
    .add(vec2(thick.sub(0.5).mul(0.05), 0));
  const drawn = texture(shape, spot.div(vec2(wide, tall)).add(0.5)).toVar();
  const mass = drawn.r
    .mul(1.25)
    .add(drawn.g.mul(0.55))
    .mul(thick.sub(0.46).mul(1.7).add(1))
    .mul(here.mul(0.75).add(0.25))
    .sub(here.oneMinus().mul(0.32));
  const breath = sin(fogSeconds.mul(0.55).add(at.y.mul(2.2)))
    .mul(0.07)
    .add(1);
  const cover = smoothstep(mix(-0.02, 0.08, returned), mix(1, 0.9, returned), mass.mul(breath)).mul(0.96);
  const crested = shade.add(
    vec3(0.3, 0.18, 0.62)
      .mul(smoothstep(0.55, 1.2, mass))
      .mul(catches)
      .mul(0.45),
  );

  const seen = dispelled({ at, cleared, cover, shade: crested, thick, noise: cloudNoise, seconds: fogSeconds });
  const insideTheSheet = smoothstep(0.5, 0.4, abs(at.x.div(wide))).mul(smoothstep(0.5, 0.42, abs(at.y.div(tall))));
  const tone = seen.shade.mul(vec3(1.1, 1, 0.8)).toVar();
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide });
  material.forceSinglePass = true;
  material.colorNode = max(mix(tone, vec3(tone.dot(vec3(0.3, 0.5, 0.2))), 0.16).mul(dim), 0)
    .min(1)
    .pow(2.2);
  material.opacityNode = seen.cover.mul(insideTheSheet);
  const mesh = new Mesh(new PlaneGeometry(wide, tall), material);
  mesh.renderOrder = 6;
  return { mesh, cleared, returned };
};
