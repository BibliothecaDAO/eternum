import type Node from "three/src/nodes/core/Node.js";
import { step } from "three/tsl";

import { groundNoiseWithLean } from "./ground-noise";

export interface Relief {
  height: Node<"float">;
  slope: Node<"vec2">;
}

const FINE_TUFTS = 0.45;

export function tufts(at: Node<"vec2">): Relief {
  const broad = groundNoiseWithLean(at.mul(3.2));
  const fine = groundNoiseWithLean(at.mul(7.4).add(3.7));
  const height = broad.height.abs().add(fine.height.abs().mul(FINE_TUFTS)).mul(1.5).oneMinus().toVar();
  const slope = broad.lean
    .mul(broad.height.sign().mul(3.2))
    .add(fine.lean.mul(fine.height.sign().mul(7.4 * FINE_TUFTS)))
    .mul(-1.5);
  return { height: height.clamp(0, 1).toVar(), slope: slope.mul(step(0, height)) };
}
