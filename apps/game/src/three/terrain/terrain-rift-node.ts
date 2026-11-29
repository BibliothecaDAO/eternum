import type Node from "three/src/nodes/core/Node.js";
import { Fn, If, abs, color, float, fract, mix, mx_noise_float, smoothstep, struct, vec2, vec3 } from "three/tsl";

import { plates } from "./terrain-ground-node";

const RiftLook = struct({ albedo: "vec3", glow: "vec3" });

const WALL_ROCK = color("#2a1a33");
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
      const flow = mx_noise_float(vec2(along.mul(7).sub(input.time.mul(1.2)), input.at.x.add(input.at.y).mul(4)))
        .mul(0.5)
        .add(0.5);
      const surge = smoothstep(
        0.14,
        0,
        abs(
          along
            .mul(0.5)
            .add(0.5)
            .sub(fract(input.time.mul(0.22)).mul(1.4).sub(0.2)),
        ),
      );
      const rising = mix(ABYSS, VIOLET, depth)
        .mul(depth.pow(4))
        .mul(pulse.mul(0.6).add(0.9))
        .mul(surge.mul(1.5).add(1));
      const coreEdge = mix(float(0.97), float(0.88), breath);
      const core = smoothstep(coreEdge, 1, depth)
        .mul(flow.mul(0.8).add(0.6))
        .add(surge.mul(smoothstep(0.8, 1, depth)));
      const hot = mix(MAGENTA.mul(2.2), WHITE_HOT, smoothstep(0.3, 0.9, core.mul(pulse.mul(0.4).add(0.8))));
      const banks = glowReach.mul(wall.oneMinus());
      const split = smoothstep(0.32, 0.08, plates(input.at.mul(1.6)));
      const veins = split.mul(smoothstep(0.15, 0.85, banks)).mul(breath.mul(0.5).add(0.7));
      const scorch = smoothstep(0, 0.7, banks).mul(grain.mul(0.3).add(0.85));
      albedo.assign(mix(albedo, mix(albedo.mul(0.28), WALL_ROCK.mul(1.4), 0.4), scorch));
      albedo.assign(mix(albedo, WALL_ROCK, veins.mul(0.6)));
      const spill = VIOLET.mul(banks.pow(5)).mul(breath.mul(0.1).add(0.15));
      glow.assign(rising.mul(1.6).add(hot.mul(core).mul(3)).add(MAGENTA.mul(veins).mul(1.8)).add(spill));
    });
    return RiftLook(albedo, glow);
  })();
}
