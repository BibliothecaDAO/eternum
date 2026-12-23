import type { Node, UniformNode } from "three/webgpu";
import {
  abs,
  clamp,
  float,
  length,
  max,
  min,
  mix,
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
const LOW_MIST = { grey: 0.6, thick: 0.4 };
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
  const low = max(drifting, firelight).mul(face);
  const high = max(resting, crossing);
  const lowColour = mix(mix(light.rgb, vec3(0.82, 0.85, 0.84), LOW_MIST.grey), vec3(1, 0.82, 0.42), across.w);
  const colour = mix(lowColour, vec3(1, 0.95, 0.8), clamp(high.div(max(high.add(low), 0.001)), 0, 1));
  return vec4(colour, clamp(max(high, low), 0, 1).mul(light.a));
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
