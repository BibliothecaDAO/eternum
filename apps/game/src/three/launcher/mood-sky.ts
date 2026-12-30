import {
  type AmbientLight,
  Color,
  type DirectionalLight,
  type HemisphereLight,
  type Scene,
  Vector3,
  Vector4,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  atan,
  cameraPosition,
  dot,
  exp,
  float,
  fog,
  length,
  max,
  mix,
  mx_fractal_noise_float,
  normalWorldGeometry,
  normalize,
  positionWorld,
  pow,
  smoothstep,
  uniform,
  vec2,
  vec3,
} from "three/tsl";

import type { WaterAir } from "@/three/terrain/terrain-water-node";
import type { Grade } from "@/three/map-finish";

import { type CloudPicture, drawClouds } from "./cloud-picture";

export interface Mood {
  sun: { turn: number; height: number; color: string; power: number; key?: { turn: number; height: number } };
  sky: { zenith: string; middle: string; horizon: string; glow: string; glowPower: number };
  clouds: { lit: string; shade: string; amount: number; height: number };
  fill: { sky: string; ground: string; power: number; ambient: string; ambientPower: number };
  haze: { color: string; warm?: string; from: number; density: number; low: number; lowDensity: number };
  peaks?: { near: string; far: string; snow: string; tall: number; from: number };
  water?: WaterAir;
  grade: Grade;
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const colour = (hex: string) => new Vector3().setFromColor(new Color(hex));

const way = ({ turn, height }: { turn: number; height: number }) =>
  new Vector3(
    Math.sin(radians(turn)) * Math.cos(radians(height)),
    Math.sin(radians(height)),
    Math.cos(radians(turn)) * Math.cos(radians(height)),
  );
export const sunWay = ({ sun }: Mood) => way(sun);

const blend = (one: unknown, other: unknown, share: number): unknown => {
  if (one === undefined || other === undefined) return one ?? other;
  if (typeof one === "number") return one + ((other as number) - one) * share;
  if (typeof one === "string") return `#${new Color(one).lerp(new Color(other as string), share).getHexString()}`;
  if (Array.isArray(one)) return one.map((part, index) => blend(part, (other as unknown[])[index], share));
  const [from, to] = [one, other] as Record<string, unknown>[];
  return Object.fromEntries(Object.keys({ ...from, ...to }).map((key) => [key, blend(from![key], to![key], share)]));
};

export const blendMoods = (moods: readonly { mood: Mood; weight: number }[]): Mood => {
  const [first, ...rest] = moods as [{ mood: Mood; weight: number }];
  let { mood, weight } = first;
  for (const next of rest as typeof moods) {
    weight += next.weight;
    mood = blend(mood, next.mood, next.weight / weight) as Mood;
  }
  return mood;
};

export class MoodSky {
  private readonly zenith;
  private readonly middle;
  private readonly horizon;
  private readonly glow;
  private readonly lit;
  private readonly shade;
  private readonly haze;
  private readonly toSun;
  private readonly warmHaze;
  private readonly hazeParts;
  private readonly seconds = uniform(0);
  private readonly clouds: CloudPicture | null;

  constructor(
    private readonly scene: Scene,
    private mood: Mood,
  ) {
    const { sky, clouds, haze } = mood;
    this.zenith = uniform(colour(sky.zenith));
    this.middle = uniform(colour(sky.middle));
    this.horizon = uniform(colour(sky.horizon));
    this.glow = uniform(colour(sky.glow).multiplyScalar(sky.glowPower));
    this.lit = uniform(colour(clouds.lit));
    this.shade = uniform(colour(clouds.shade));
    this.haze = uniform(colour(haze.color));
    this.toSun = uniform(sunWay(mood));
    this.warmHaze = uniform(colour(haze.warm ?? haze.color));
    this.hazeParts = uniform(new Vector4(haze.from, haze.density, haze.low, haze.lowDensity));
    const ray = normalize(normalWorldGeometry);
    this.clouds = clouds.amount > 0 ? drawClouds((at) => this.cloudsAt(at), pictureSpotOf(ray)) : null;
    scene.backgroundNode = this.skyAlong(ray);
    const away = positionWorld.sub(cameraPosition);
    const far = length(away);
    const outward = normalize(away);
    const warm = pow(max(dot(outward, this.toSun), 0), 6);
    const side = smoothstep(
      0.1,
      0.97,
      dot(normalize(outward.mul(vec3(1, 0, 1))), normalize(this.toSun.mul(vec3(1, 0, 1)))),
    );
    const air = mix(this.haze, this.warmHaze, side);
    const { x: from, y: density, z: floor, w: lowDensity } = this.hazeParts;
    const thick = float(1).sub(exp(max(far.sub(from), 0).mul(density.negate())));
    const low = exp(max(positionWorld.y.sub(floor), 0).mul(-1.1)).mul(
      float(1).sub(exp(max(far.sub(from.mul(0.6)), 0).mul(lowDensity.negate()))),
    );
    scene.fogNode = fog(air.add(this.glow.mul(warm.mul(0.35))) as never, max(thick, low).clamp(0, 0.985) as never);
  }

  wear(mood: Mood): void {
    const { sky, clouds, haze } = mood;
    this.mood = mood;
    this.zenith.value.copy(colour(sky.zenith));
    this.middle.value.copy(colour(sky.middle));
    this.horizon.value.copy(colour(sky.horizon));
    this.glow.value.copy(colour(sky.glow).multiplyScalar(sky.glowPower));
    this.lit.value.copy(colour(clouds.lit));
    this.shade.value.copy(colour(clouds.shade));
    this.haze.value.copy(colour(haze.color));
    this.warmHaze.value.copy(colour(haze.warm ?? haze.color));
    this.toSun.value.copy(sunWay(mood));
    this.hazeParts.value.set(haze.from, haze.density, haze.low, haze.lowDensity);
  }

  dress(parts: { sun: DirectionalLight; ambient: AmbientLight; hemisphere: HemisphereLight }, delta: number) {
    const { sun, fill } = this.mood;
    this.seconds.value += delta;
    parts.sun.color.set(sun.color);
    parts.sun.intensity = sun.power;
    parts.sun.position.copy(parts.sun.target.position).addScaledVector(way(sun.key ?? sun), 24);
    parts.hemisphere.color.set(fill.sky);
    parts.hemisphere.groundColor.set(fill.ground);
    parts.hemisphere.intensity = fill.power;
    parts.ambient.color.set(fill.ambient);
    parts.ambient.intensity = fill.ambientPower;
  }

  dispose(): void {
    (this.scene.backgroundNode as Node | null)?.dispose();
    this.scene.backgroundNode = null;
    this.clouds?.dispose();
    this.scene.fogNode = null;
  }

  private skyAlong(ray: Node<"vec3">): Node<"vec3"> {
    const up = ray.y.max(0);
    const near = max(dot(ray, this.toSun), 0);
    const base = mix(mix(this.horizon, this.middle, smoothstep(0, 0.16, up)), this.zenith, smoothstep(0.12, 0.6, up));
    const halo = pow(near, 7)
      .mul(0.35)
      .add(pow(near, 60).mul(0.7))
      .add(smoothstep(0.9986, 0.9992, near).mul(6));
    const clear = base.add(this.glow.mul(halo)) as unknown as Node<"vec3">;
    if (!this.clouds) return clear;
    const drawn = this.clouds.shown;
    const body = drawn.r;
    const light = drawn.g.add(pow(near, 4).mul(0.35));
    const edge = pow(near, 8).mul(body.oneMinus()).mul(2.2);
    const cloud = mix(this.shade, this.lit, light.clamp(0, 1)).add(this.glow.mul(edge.mul(0.5)));
    const thin = smoothstep(0.015, 0.11, ray.y);
    return mix(clear, cloud, body.mul(thin).mul(0.96)) as unknown as Node<"vec3">;
  }

  private cloudsAt(at: Node<"vec2">): Node<"vec2"> {
    const { clouds } = this.mood;
    const turn = at.x.sub(0.5).mul(Math.PI * 2);
    const up = at.y;
    const flat = vec3(turn.mul(5.2), up.mul(11).sub(2), this.seconds.mul(0.008));
    const warp = mx_fractal_noise_float(flat.mul(0.6).add(11), 2).mul(0.55);
    const field = (shift: Node<"vec3">) =>
      mx_fractal_noise_float(flat.add(shift).add(vec3(warp, warp.mul(0.4), 0)), 6, 2.05, 0.5);
    const puff = field(vec3(0)).toVar();
    const lean = field(vec3(this.toSun.x.mul(0.3), 0.32, 0)).toVar();
    const height = uniform(clouds.height);
    const bank = smoothstep(height.add(0.3), height.mul(0.4), up).mul(uniform(clouds.amount));
    const body = smoothstep(float(0.3).sub(bank.mul(0.5)), float(0.55).sub(bank.mul(0.5)), puff);
    return vec2(body, smoothstep(-0.28, 0.3, puff.sub(lean)).mul(0.8)) as unknown as Node<"vec2">;
  }
}

const pictureSpotOf = (ray: Node<"vec3">): Node<"vec2"> =>
  vec2(
    atan(ray.x, ray.z.negate())
      .div(Math.PI * 2)
      .add(0.5),
    ray.y.max(0),
  ) as unknown as Node<"vec2">;
