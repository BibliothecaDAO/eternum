import type Node from "three/src/nodes/core/Node.js";
import { step } from "three/tsl";

import { groundNoiseWithLean } from "./ground-noise";

export interface Relief {
  height: Node<"float">;
  slope: Node<"vec2">;
}

export function tufts(at: Node<"vec2">): Relief {
  const broad = groundNoiseWithLean(at.mul(2.4));
  const fine = groundNoiseWithLean(at.mul(7.4).add(3.7));
  const height = broad.height.mul(0.6).add(fine.height.mul(0.26)).add(0.5).toVar();
  const slope = broad.lean.mul(2.4 * 0.6).add(fine.lean.mul(7.4 * 0.26));
  return { height: height.clamp(0, 1).toVar(), slope: slope.mul(step(0, height)).mul(step(height, 1)) };
}
