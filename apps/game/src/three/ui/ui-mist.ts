import type { Node, UniformNode } from "three/webgpu";
import {
  abs,
  clamp,
  float,
  length,
  max,
  min,
  mix,
  sin,
  smoothstep,
  step,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

import { CROSSING_LIGHT } from "./ui-mist-look";
import { FROZEN_AT, MIST_SECONDS, mistSeconds } from "./ui-mist-memory";
import { mistPicture, TALL_PER_WIDE } from "./ui-mist-picture";

const [WARM_RED, WARM_GREEN, WARM_BLUE] = CROSSING_LIGHT;
const CLOUD_PX = 420;
const DRIFT = { x: 0.036, y: 0.045 };
const SECOND = { scale: 2.1, x: -0.05, y: 0.035 };
const GLINT = { finer: 3, pace: 2.3, touched: 0.35, band: 0.1, bright: 1.5 };
const FIRELIGHT = { every: 7, crosses: 2.4, band: 0.2, bright: 0.5 };
const LOW_MIST = { grey: 0.3, thick: 0.5 };
const EMBERS = { finer: 4.5, pace: 5, bright: 0.85 };
const BURST = { spread: 0.42, climbs: 0.11, turns: 0.02, inner: 0.44, licks: 0.8 };
const SPARKS = { cell: 88, rises: 9, sways: 6, size: 1.6, among: 0.35, bright: 0.8 };
export const INSIDE_FOOT_LIGHT = 0.1;
const RIM_PX = 9;
const CLEAR_TOP = 0.2;
const FEATHER = { reach: 1.4, ragged: 1.4 };
export const VEIL_LIGHTENS = 0.7;
export const VEIL_FOOT_LIGHT = 0.06;
const SWEEP = { from: -1.4, across: 2.8, band: 0.16, rimPx: 3 };
const HALF_ROOT_THREE = Math.sqrt(3) / 2;

interface MistFields {
  local: Node<"vec2">;
  half: Node<"vec2">;
  point: Node<"vec2">;
  deep: Node<"vec4">;
  light: Node<"vec4">;
  glow: Node<"vec4">;
  touch: Node<"vec4">;
  radius: Node<"float">;
  reach: Node<"float">;
  veil: Node<"float">;
  hexagon: Node<"float">;
  veils: Node<"float">;
}

export const mistClock = (): UniformNode<"float", number> => {
  const clock = uniform(0);
  clock.onRenderUpdate(mistSeconds);
  return clock;
};

const cloudAt = (point: Node<"vec2">, clock: Node<"float">): Node<"float"> => {
  const at = point.div(vec2(CLOUD_PX, CLOUD_PX * TALL_PER_WIDE));
  const drift = (x: number, y: number) => vec2(clock.mul(x).fract(), clock.mul(y / TALL_PER_WIDE).fract());
  const wide = texture(mistPicture(), at.add(drift(DRIFT.x, DRIFT.y))).level(float(0)).r;
  const fine = texture(mistPicture(), at.mul(SECOND.scale).add(drift(SECOND.x, SECOND.y))).level(float(0)).r;
  return wide.mul(0.62).add(fine.mul(0.38));
};

interface GlintFields {
  point: Node<"vec2">;
  metal: Node<"float">;
  face: Node<"float">;
  light: Node<"vec4">;
  touch: Node<"vec4">;
  sweptAt: Node<"float">;
  across: Node<"vec4">;
}

const levelOf = (touch: Node<"vec4">, clock: Node<"float">): Node<"float"> =>
  mix(touch.x, touch.y, smoothstep(0, 1, clamp(clock.sub(touch.z).div(MIST_SECONDS.touch), 0, 1)));

export const glintNode = (fields: GlintFields, clock: Node<"float">): Node<"vec4"> => {
  const { point, metal, face, light, touch, sweptAt, across } = fields;
  const moves = step(FROZEN_AT + 1, touch.z);
  const cloud = cloudAt(point.mul(GLINT.finer), clock.mul(GLINT.pace).mul(moves));
  const drifting = smoothstep(0.35, 0.7, cloud).mul(across.z).mul(LOW_MIST.thick);
  const resting = metal.mul(levelOf(touch, clock)).mul(GLINT.touched);
  const passed = clamp(clock.sub(sweptAt).div(MIST_SECONDS.sweep), 0, 1);
  const slant = point.x.add(point.y.mul(0.5)).sub(across.x).div(across.y);
  const band = clamp(abs(slant.sub(mix(-GLINT.band, 1 + GLINT.band, passed))).div(GLINT.band), 0, 1).oneMinus();
  const crossing = band.mul(band).mul(metal).mul(GLINT.bright).mul(step(passed, 0.999));
  const walked = clamp(
    clock
      .div(FIRELIGHT.every)
      .fract()
      .mul(FIRELIGHT.every / FIRELIGHT.crosses),
    0,
    1,
  );
  const near = clamp(abs(slant.sub(mix(-FIRELIGHT.band, 1 + FIRELIGHT.band, walked))).div(FIRELIGHT.band), 0, 1);
  const firelight = smoothstep(0, 1, near.oneMinus()).mul(FIRELIGHT.bright).mul(across.w).mul(moves);
  const molten = smoothstep(0.42, 0.64, cloudAt(point.mul(EMBERS.finer), clock.mul(EMBERS.pace).mul(moves)));
  const embers = molten.mul(face).mul(EMBERS.bright).mul(across.w);
  const low = max(max(drifting.mul(face), embers), firelight.mul(max(face, metal.mul(0.7))));
  const high = max(resting, crossing);
  const lowColour = mix(mix(light.rgb, vec3(0.82, 0.85, 0.84), LOW_MIST.grey), vec3(1, 0.86, 0.4), across.w);
  const colour = mix(lowColour, vec3(1, 0.95, 0.8), clamp(high.div(max(high.add(low), 0.001)), 0, 1));
  return vec4(colour, clamp(max(high, low), 0, 1).mul(light.a));
};

interface InsideFields {
  point: Node<"vec2">;
  face: Node<"float">;
  light: Node<"vec4">;
  glow: Node<"vec4">;
  within: Node<"vec4">;
  veil: Node<"float">;
}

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

export const insideNode = (fields: InsideFields, clock: Node<"float">): Node<"vec4"> => {
  const { point, face, light, glow, within, veil } = fields;
  const time = clock.mul(step(FROZEN_AT + 1, within.w));
  const cloud = cloudAt(point, time).toVar();
  const billow = smoothstep(0.38, 0.62, cloud).toVar();
  const down = clamp(point.y.sub(within.x).div(within.y), 0, 1);
  const drifting = billow.mul(mix(CLEAR_TOP, 1, down)).mul(light.a);
  const foot = smoothstep(0.6, 1, down)
    .mul(mix(0.5, 1, billow))
    .mul(INSIDE_FOOT_LIGHT);
  const sparks = sparksAt(point, time).mul(SPARKS.bright).mul(within.z);
  const bright = max(foot, sparks);
  const together = bright.add(drifting.mul(bright.oneMinus()));
  const colour = mix(light.rgb, glow.rgb, bright.div(max(together, 0.001)));
  const opens = step(0, veil);
  const age = clock.sub(abs(veil)).div(mix(MIST_SECONDS.closes, MIST_SECONDS.opens, opens));
  const covered = smoothstep(0, 1, clamp(clamp(age, 0, 1).oneMinus().mul(1.9).sub(cloud.mul(0.9)), 0, 1));
  return mix(vec4(colour, together), vec4(light.rgb, covered), step(0.001, abs(veil))).mul(vec4(1, 1, 1, face));
};

export const mistNode = (fields: MistFields, ratio: Node<"float">, clock: Node<"float">): Node<"vec4"> => {
  const { local, point, deep, light, glow, touch, radius, reach, veil, hexagon, veils } = fields;
  const half = fields.half.sub(reach);
  const corners = abs(local).sub(half.sub(radius));
  const boxed = length(max(corners, vec2(0)))
    .add(min(max(corners.x, corners.y), 0))
    .sub(radius);
  const hexed = max(abs(local.x), abs(local.x).mul(0.5).add(abs(local.y).mul(HALF_ROOT_THREE))).sub(half.x);
  const outside = mix(boxed, hexed, hexagon);
  const cloud = cloudAt(point, clock.mul(step(FROZEN_AT + 1, touch.z))).toVar();
  const billow = smoothstep(0.38, 0.62, cloud).toVar();
  const crisp = clamp(float(0.5).sub(outside.mul(ratio)), 0, 1);
  const away = clamp(outside.div(max(reach, 0.001)), 0, 1);
  const dissolved = clamp(away.mul(FEATHER.reach).add(billow.sub(0.5).mul(away).mul(FEATHER.ragged)), 0, 1);
  const within = mix(crisp, smoothstep(0, 1, dissolved).oneMinus(), veils).toVar();

  const down = clamp(local.y.div(half.y).mul(0.5).add(0.5), 0, 1);
  const drifting = smoothstep(0.25, 0.85, cloud)
    .mul(mix(CLEAR_TOP, 1, down.mul(down)))
    .mul(deep.a);
  const pooled = down
    .mul(down)
    .mul(down)
    .mul(mix(0.75, 1.25, cloud))
    .mul(light.a);
  const mist = vec4(
    mix(mix(deep.rgb, light.rgb, cloud.mul(cloud).mul(0.7)), light.rgb, pooled),
    drifting.oneMinus().mul(pooled.oneMinus()).oneMinus().mul(within),
  );
  const atTheFoot = smoothstep(0.55, 1, down)
    .mul(mix(0.5, 1, billow))
    .mul(VEIL_FOOT_LIGHT);
  const ground = vec4(
    mix(mix(deep.rgb, light.rgb, billow.mul(VEIL_LIGHTENS)), glow.rgb, atTheFoot),
    deep.a.mul(within),
  );
  const resting = mix(mist, ground, veils);

  const level = levelOf(touch, clock);
  const beyond = away.oneMinus();
  const rim = clamp(outside.negate().div(RIM_PX), 0, 1).oneMinus();
  const halo = mix(beyond.mul(beyond).mul(step(0.001, reach)), rim.mul(rim), within);
  const passed = clamp(clock.sub(touch.w).div(MIST_SECONDS.sweep), 0, 1);
  const slant = local.x.add(local.y.mul(0.5)).div(half.x.add(half.y.mul(0.5)));
  const front = passed.mul(SWEEP.across).add(SWEEP.from);
  const band = clamp(abs(slant.sub(front)).div(SWEEP.band), 0, 1)
    .oneMinus()
    .mul(step(passed, 0.999));
  const metal = clamp(outside.negate().div(SWEEP.rimPx), 0, 1).oneMinus();
  const crossing = band.mul(band).mul(metal).mul(within);
  const glowing = halo.mul(level);
  const lit = clamp(max(glowing, crossing), 0, 1).mul(glow.a);
  const litColour = mix(glow.rgb, vec3(WARM_RED, WARM_GREEN, WARM_BLUE), clamp(crossing.sub(glowing).mul(4), 0, 1));

  const under = resting.a.mul(lit.oneMinus());
  const together = lit.add(under);
  const behind = vec4(litColour.mul(lit).add(resting.rgb.mul(under)).div(max(together, 0.001)), together);

  const opens = step(0, veil);
  const age = clock.sub(abs(veil)).div(mix(MIST_SECONDS.closes, MIST_SECONDS.opens, opens));
  const thick = clamp(age, 0, 1).oneMinus();
  const covered = smoothstep(0, 1, clamp(thick.mul(1.9).sub(cloud.mul(0.9)), 0, 1));
  const over = vec4(mix(deep.rgb, light.rgb, cloud.mul(cloud).mul(0.5)), covered.mul(within));

  return mix(behind, over, step(0.001, abs(veil)));
};

interface BurstFields {
  local: Node<"vec2">;
  half: Node<"vec2">;
  point: Node<"vec2">;
  light: Node<"vec4">;
  still: Node<"float">;
}

export const burstNode = (fields: BurstFields, clock: Node<"float">): Node<"vec4"> => {
  const { local, half, point, light, still } = fields;
  const time = clock.mul(step(FROZEN_AT + 1, still));
  const at = local.div(half);
  const far = length(at).toVar();
  const way = at.div(max(far, 0.001));
  const noise = (scale: number, pull: number, pace: number) =>
    texture(
      mistPicture(),
      way.mul(scale).add(vec2(time.mul(BURST.turns).fract(), far.mul(pull).sub(time.mul(pace)).fract())),
    ).level(float(0)).r;
  const broad = smoothstep(0.34, 0.66, noise(BURST.spread, 0.1, BURST.climbs));
  const thin = smoothstep(0.36, 0.64, noise(BURST.spread * 2.7, 0.16, BURST.climbs * 1.7));
  const reach = broad.mul(0.6).add(thin.mul(0.4)).mul(BURST.licks).mul(0.85).add(BURST.inner);
  const flame = smoothstep(0, 0.5, reach.sub(far)).toVar();
  const heat = clamp(flame.mul(1.25).sub(far.mul(0.55)).add(thin.mul(0.15)), 0, 1).toVar();
  const outer = light.rgb.mul(vec3(0.62, 0.42, 0.9));
  const warm = mix(outer, light.rgb, smoothstep(0.05, 0.4, heat));
  const colour = mix(warm, vec3(1, 0.93, 0.78), smoothstep(0.5, 0.95, heat));
  const haze = smoothstep(0, 1, far.oneMinus()).mul(0.6);
  const sparks = sparksAt(point.mul(1.3), time.mul(2.5)).mul(smoothstep(0, 0.3, far.oneMinus()));
  const covered = max(max(flame, haze), sparks);
  return vec4(mix(colour, vec3(1, 0.9, 0.62), sparks), covered.mul(light.a));
};
