import {
  DataTexture,
  DataUtils,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  Mesh,
  MirroredRepeatWrapping,
  PlaneGeometry,
  RedFormat,
  type Texture,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  abs,
  float,
  max,
  mix,
  normalize,
  positionGeometry,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { dispelled } from "./fog-dispel";

export type FogPoint = readonly [x: number, y: number];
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

const NOISE = { pixels: 512, span: 16 } as const;

export const fogSeconds = uniform(9);

let noisePicture: DataTexture | null = null;

const fraction = (value: number): number => value - Math.floor(value);
const quintic = (share: number): number => share ** 3 * (share * (share * 6 - 15) + 10);

const latticeValue = (() => {
  const known = new Map<number, number>();
  return (column: number, line: number): number => {
    const key = column * 4096 + line;
    const held = known.get(key);
    if (held !== undefined) return held;
    const x = fraction(column * 123.34);
    const y = fraction(line * 456.21);
    const mixed = x * (x + 45.32) + y * (y + 45.32);
    const value = fraction((x + mixed) * (y + mixed));
    known.set(key, value);
    return value;
  };
})();

const smoothNoise = (x: number, y: number): number => {
  const [column, line] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [quintic(x - column), quintic(y - line)];
  const above = latticeValue(column, line) * (1 - across) + latticeValue(column + 1, line) * across;
  const below = latticeValue(column, line + 1) * (1 - across) + latticeValue(column + 1, line + 1) * across;
  return above * (1 - down) + below * down;
};

const cloudyNoise = (atX: number, atY: number): number => {
  let [x, y, strength, sum] = [atX, atY, 0.5, 0];
  for (let octave = 0; octave < 5; octave += 1) {
    sum += strength * smoothNoise(x, y);
    [x, y] = [(0.8 * x - 0.6 * y) * 2.03 + 7.1, (0.6 * x + 0.8 * y) * 2.03 + 7.1];
    strength *= 0.46;
  }
  return sum;
};

const paintedNoise = (): DataTexture => {
  if (noisePicture) return noisePicture;
  const { pixels, span } = NOISE;
  const spotOf = (pixel: number) => ((pixel + 0.5) * span) / pixels - 1;
  const values = Uint16Array.from({ length: pixels * pixels }, (_, at) =>
    DataUtils.toHalfFloat(cloudyNoise(spotOf(at % pixels), spotOf(Math.floor(at / pixels)))),
  );
  noisePicture = new DataTexture(values, pixels, pixels, RedFormat, HalfFloatType);
  noisePicture.wrapS = noisePicture.wrapT = MirroredRepeatWrapping;
  noisePicture.minFilter = noisePicture.magFilter = LinearFilter;
  noisePicture.needsUpdate = true;
  return noisePicture;
};

export const fogNoise = (at: Node<"vec2">): Node<"float"> => texture(paintedNoise(), at.add(1).div(NOISE.span)).r;

const cloudAt = (at: Node<"vec2">) => {
  const seconds = fogSeconds;
  const bend = vec2(
    fogNoise(at.add(vec2(0, seconds.mul(0.11)))),
    fogNoise(at.add(vec2(5.2, 1.3)).sub(seconds.mul(0.09))),
  );
  const bent = at.add(bend.mul(1.35));
  const folds = vec2(
    fogNoise(bent.add(vec2(1.7, 9.2)).add(seconds.mul(0.13))),
    fogNoise(bent.add(vec2(8.3, 2.8)).sub(seconds.mul(0.1))),
  ).toVar();
  return { thick: fogNoise(at.add(folds.mul(1.5))).toVar(), folds };
};

const shadeOf = (at: Node<"vec2">, cloud: ReturnType<typeof cloudAt>, behind: Node<"float">, glow: number) => {
  const { thick, folds } = cloud;
  const lit = thick.sub(behind).mul(4.6).add(0.46).clamp(0, 1);
  const body = smoothstep(0.24, 0.7, thick);
  const deep = mix(vec3(0.092, 0.046, 0.205), vec3(0.19, 0.095, 0.4), body);
  const raised = mix(deep, vec3(0.4, 0.24, 0.74), lit.pow(2.2).mul(body).mul(0.95));
  const warmed = mix(raised, vec3(0.6, 0.27, 0.72), smoothstep(0.52, 0.8, folds.x).mul(0.13).mul(body));
  const folded = warmed.mul(mix(1, 0.72, smoothstep(0.35, 0.62, folds.y)));
  const heart = at
    .dot(at)
    .mul(-4.2)
    .exp()
    .mul(glow * 0.34 + 0.05);
  return { lit, shade: folded.add(vec3(0.42, 0.22, 0.95).mul(heart).mul(thick.mul(0.9).add(0.45))) };
};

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
  const cloud = cloudAt(drifting);
  const { thick, folds } = cloud;
  const behind = cloudAt(drifting.add(normalize(vec2(-0.5, 0.9)).mul(0.15))).thick;
  const { lit, shade } = shadeOf(at, cloud, behind, glow);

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
      .mul(lit)
      .mul(0.45),
  );

  const seen = dispelled({ at, cleared, cover, shade: crested, thick, noise: fogNoise, seconds: fogSeconds });
  const insideTheSheet = smoothstep(0.5, 0.4, abs(at.x.div(wide))).mul(smoothstep(0.5, 0.42, abs(at.y.div(tall))));
  const tone = seen.shade.mul(vec3(1.1, 1, 0.8)).toVar();
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide });
  material.colorNode = max(mix(tone, vec3(tone.dot(vec3(0.3, 0.5, 0.2))), 0.16).mul(dim), 0)
    .min(1)
    .pow(2.2);
  material.opacityNode = seen.cover.mul(insideTheSheet);
  const mesh = new Mesh(new PlaneGeometry(wide, tall), material);
  mesh.renderOrder = 6;
  return { mesh, cleared, returned };
};
