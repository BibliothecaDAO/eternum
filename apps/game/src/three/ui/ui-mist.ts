import type { Node, UniformNode } from "three/webgpu";
import { clamp, float, length, max, mix, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { mistPicture } from "./ui-mist-picture";

const BURST = { spread: 0.34, climbs: 0.17, turns: 0.02, inner: 0.44, licks: 0.8 };
const SPARKS = { cell: 88, rises: 9, sways: 6, size: 1.6, among: 0.35, bright: 0.8 };

export const mistClock = (): UniformNode<"float", number> => {
  const clock = uniform(0);
  clock.onRenderUpdate(() => performance.now() / 1000);
  return clock;
};

const sparksAt = (point: Node<"vec2">, clock: Node<"float">): Node<"float"> => {
  const risen = vec2(point.x, point.y.add(clock.mul(SPARKS.rises))).div(SPARKS.cell);
  const cell = risen.floor();
  const chance = (across: number, down: number) =>
    sin(cell.dot(vec2(across, down)))
      .mul(43758.5)
      .fract();
  const [aside, along, chosen] = [chance(12.99, 78.23), chance(39.35, 11.14), chance(73.16, 52.24)];
  const swayed = sin(clock.mul(0.6).add(chosen.mul(40))).mul(SPARKS.sways / SPARKS.cell);
  const at = vec2(aside.mul(0.7).add(0.15).add(swayed), along.mul(0.7).add(0.15));
  const far = length(risen.fract().sub(at)).mul(SPARKS.cell);
  const breath = sin(clock.mul(0.9).add(aside.mul(40)))
    .mul(0.35)
    .add(0.65);
  return smoothstep(0, SPARKS.size, far).oneMinus().mul(step(chosen, SPARKS.among)).mul(breath);
};

interface BurstFields {
  local: Node<"vec2">;
  half: Node<"vec2">;
  point: Node<"vec2">;
  light: Node<"vec4">;
}

export const burstNode = (fields: BurstFields, time: Node<"float">): Node<"vec4"> => {
  const { local, half, point, light } = fields;
  const at = local.div(half);
  const far = length(at).toVar();
  const way = at.div(max(far, 0.001));
  const noise = (scale: number, pull: number, pace: number) =>
    texture(
      mistPicture(),
      way.mul(scale).add(vec2(time.mul(BURST.turns).fract(), far.mul(pull).sub(time.mul(pace)).fract())),
    ).level(float(0)).r;
  const broad = smoothstep(0.3, 0.7, noise(BURST.spread, 0.22, BURST.climbs));
  const thin = smoothstep(0.36, 0.64, noise(BURST.spread * 2.7, 0.16, BURST.climbs * 1.7));
  const reach = broad.mul(0.78).add(thin.mul(0.22)).mul(BURST.licks).mul(0.85).add(BURST.inner);
  const flame = smoothstep(0, 0.72, reach.sub(far)).toVar();
  const heat = clamp(flame.mul(1.25).sub(far.mul(0.55)).add(thin.mul(0.15)), 0, 1).toVar();
  const outer = light.rgb.mul(vec3(0.62, 0.42, 0.9));
  const warm = mix(outer, light.rgb, smoothstep(0.05, 0.4, heat));
  const colour = mix(warm, vec3(0.95, 0.8, 1), smoothstep(0.62, 1.05, heat));
  const haze = smoothstep(0, 1, far.oneMinus()).mul(0.6);
  const sparks = sparksAt(point.mul(1.3), time.mul(2.5)).mul(smoothstep(0, 0.3, far.oneMinus()));
  const covered = max(max(flame, haze), sparks);
  return vec4(mix(colour, vec3(1, 0.9, 0.62), sparks), covered.mul(light.a));
};
