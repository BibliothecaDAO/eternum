import type Node from "three/src/nodes/core/Node.js";
import { Fn, If, color, float, mix, mx_noise_float, mx_worley_noise_vec2, smoothstep, struct, vec3 } from "three/tsl";

import { plates } from "./terrain-ground-node";

const RiftLook = struct({ albedo: "vec3", glow: "vec3", shade: "float" });

const WALL_ROCK = color("#2a1a33");
const BURNT_EARTH = color("#2e231c");
const ABYSS = color("#5a12c8");
const VIOLET = color("#9a3cff");
const MAGENTA = color("#f06cff");
const WHITE_HOT = vec3(2.6, 1.9, 3.2);

export interface RiftGroundInput {
  rift: Node<"vec3">;
  albedo: Node<"vec3">;
  at: Node<"vec2">;
  time: Node<"float">;
}

export function riftGroundLook(input: RiftGroundInput) {
  return Fn(() => {
    const albedo = input.albedo.toVar();
    const glow = vec3(0).toVar();
    const shade = float(1).toVar();
    const glowReach = input.rift.y;
    If(glowReach.greaterThan(0), () => {
      const depth = input.rift.x;
      const along = input.rift.z;
      const breath = input.time.mul(0.9).add(along.mul(2.3)).sin().mul(0.5).add(0.5);
      const pulse = along.mul(9).sub(input.time.mul(2.2)).sin().mul(0.5).add(0.5);
      const grain = mx_noise_float(input.at.mul(14)).mul(0.5).add(0.5);
      const wall = smoothstep(0.02, 0.35, depth);
      const rock = mix(albedo.mul(0.3), WALL_ROCK, 0.7).mul(grain.mul(0.45).add(0.65));
      albedo.assign(mix(albedo, rock.mul(depth.mul(0.85).oneMinus()), wall));
      const rising = mix(ABYSS, VIOLET, depth).mul(depth.pow(4)).mul(pulse.mul(0.6).add(0.9));
      const coreEdge = mix(float(0.97), float(0.88), breath);
      const core = smoothstep(coreEdge, 1, depth);
      const hot = mix(MAGENTA.mul(2.2), WHITE_HOT, smoothstep(0.3, 0.9, core.mul(pulse.mul(0.4).add(0.8))));
      const banks = glowReach.mul(wall.oneMinus());
      const split = smoothstep(0.2, 0.06, plates(input.at.mul(1.6)));
      const veins = split.mul(smoothstep(0.2, 0.9, banks)).mul(banks).mul(breath.mul(0.5).add(0.7));
      const ragged = mx_noise_float(input.at.mul(3.1)).mul(0.5).add(0.5);
      const scorch = smoothstep(ragged.mul(0.35).add(0.05), ragged.mul(0.35).add(0.4), banks);
      albedo.assign(mix(albedo, mix(albedo.mul(0.3), BURNT_EARTH, 0.55).mul(grain.mul(0.4).add(0.8)), scorch));
      const pebble = mx_worley_noise_vec2(input.at.mul(26), 1);
      const stones = smoothstep(0.32, 0.12, pebble.x).mul(scorch);
      const gaps = smoothstep(0.06, 0.0, pebble.y.sub(pebble.x)).mul(scorch);
      albedo.mulAssign(stones.mul(0.6).add(1).mul(gaps.mul(0.45).oneMinus()));
      albedo.assign(mix(albedo, WALL_ROCK, veins.mul(0.6)));
      const spill = VIOLET.mul(banks.pow(14)).mul(breath.mul(0.15).add(0.25));
      shade.assign(mix(float(1), float(0.25), scorch.max(wall)));
      glow.assign(rising.mul(1.6).add(hot.mul(core).mul(3)).add(MAGENTA.mul(veins).mul(2)).add(spill));
    });
    return RiftLook(albedo, glow, shade);
  })();
}
