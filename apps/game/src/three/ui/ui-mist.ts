import type { Node, UniformNode } from "three/webgpu";
import { abs, clamp, float, length, max, min, mix, smoothstep, step, texture, uniform, vec2, vec4 } from "three/tsl";

import { FROZEN_AT, MIST_SECONDS, mistSeconds } from "./ui-mist-memory";
import { mistPicture, TALL_PER_WIDE } from "./ui-mist-picture";

const CLOUD_PX = 420;
const DRIFT = { x: 0.012, y: 0.02 };
const SECOND = { scale: 2.1, x: -0.017, y: 0.013 };
const RIM_PX = 9;
const CLEAR_TOP = 0.2;
const SWEEP = { from: -1.4, across: 2.8, band: 0.32, inside: 0.16 };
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

export const mistNode = (fields: MistFields, ratio: Node<"float">, clock: Node<"float">): Node<"vec4"> => {
  const { local, point, deep, light, glow, touch, radius, reach, veil, hexagon } = fields;
  const half = fields.half.sub(reach);
  const corners = abs(local).sub(half.sub(radius));
  const boxed = length(max(corners, vec2(0)))
    .add(min(max(corners.x, corners.y), 0))
    .sub(radius);
  const hexed = max(abs(local.x), abs(local.x).mul(0.5).add(abs(local.y).mul(HALF_ROOT_THREE))).sub(half.x);
  const outside = mix(boxed, hexed, hexagon);
  const within = clamp(float(0.5).sub(outside.mul(ratio)), 0, 1);

  const cloud = cloudAt(point, clock.mul(step(FROZEN_AT + 1, touch.z))).toVar();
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

  const eased = smoothstep(0, 1, clamp(clock.sub(touch.z).div(MIST_SECONDS.touch), 0, 1));
  const level = mix(touch.x, touch.y, eased);
  const beyond = clamp(outside.div(max(reach, 0.001)), 0, 1).oneMinus();
  const rim = clamp(outside.negate().div(RIM_PX), 0, 1).oneMinus();
  const halo = mix(beyond.mul(beyond).mul(step(0.001, reach)), rim.mul(rim), within);
  const passed = clamp(clock.sub(touch.w).div(MIST_SECONDS.sweep), 0, 1);
  const slant = local.x.add(local.y.mul(0.5)).div(half.x.add(half.y.mul(0.5)));
  const front = passed.mul(SWEEP.across).add(SWEEP.from);
  const band = clamp(abs(slant.sub(front)).div(SWEEP.band), 0, 1)
    .oneMinus()
    .mul(step(passed, 0.999));
  const crossing = band
    .mul(band)
    .mul(mix(SWEEP.inside, 1, rim.mul(rim)))
    .mul(within);
  const lit = clamp(max(halo.mul(level), crossing), 0, 1).mul(glow.a);

  const under = mist.a.mul(lit.oneMinus());
  const together = lit.add(under);
  const behind = vec4(glow.rgb.mul(lit).add(mist.rgb.mul(under)).div(max(together, 0.001)), together);

  const opens = step(0, veil);
  const age = clock.sub(abs(veil)).div(mix(MIST_SECONDS.closes, MIST_SECONDS.opens, opens));
  const thick = clamp(age, 0, 1).oneMinus();
  const covered = smoothstep(0, 1, clamp(thick.mul(1.9).sub(cloud.mul(0.9)), 0, 1));
  const over = vec4(mix(deep.rgb, light.rgb, cloud.mul(cloud).mul(0.5)), covered.mul(within));

  return mix(behind, over, step(0.001, abs(veil)));
};
