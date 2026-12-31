import type Node from "three/src/nodes/core/Node.js";
import { groundNumber } from "../terrain/terrain-biome-map";
import { Vector2 } from "three";
import { uniform, positionWorld, smoothstep, vec2, vec3, mix } from "three/tsl";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";

export const weatherCentre = uniform(new Vector2());
export const unbounded = uniform(0);
export const weatherTime = uniform(0);
export const passage = uniform(0);
export const pollen = uniform(0);
export const frost = uniform(0);
export const heat = uniform(0);
export const shade = uniform(0);
export const gust = uniform(0);
export const rain = uniform(0);
export const snow = uniform(0);

export function wave() {
  const at = positionWorld.xz.sub(weatherCentre);
  const q = at.x.mul(Math.sqrt(3) / 3).sub(at.y.div(3)),
    r = at.y.mul(2 / 3);
  const reach = q.abs().max(r.abs()).max(q.add(r).abs());
  const limit = nativeRingConstants.RING_COUNT * nativeRingConstants.RING_WIDTH_STEPS;
  const safe = smoothstep(limit - 2, limit - 0.5, reach).oneMinus();
  const course = passage.mul(16);
  const drift = at.sub(vec2(course, course.mul(0.33)));
  const across = drift.x.add(at.y.add(7).mul(0.42));
  const nearest = across.div(12).add(0.5).fract().sub(0.5).mul(12);
  const front = smoothstep(3, 10, nearest.abs()).oneMinus();
  return { at, drift, front, safe };
}

export function windAppearance(kind: Node<"float">, stream: Node<"float">, front: Node<"float">, high: boolean) {
  const air = kind.equal(groundNumber("snow")).select(vec3(0.73, 0.85, 0.98), vec3(0.55, 0.65, 0.7));
  const sand = high ? vec3(0.85, 0.75, 0.55) : vec3(0.7, 0.6, 0.4);
  const dust = kind.equal(groundNumber("sand")).select(front.mul(high ? 0.4 : 0.52), 0);
  const opacity = stream.mul(high ? 0.07 : 0.11).add(dust);
  return { color: mix(air, sand, dust.div(opacity.max(0.001))), opacity };
}
