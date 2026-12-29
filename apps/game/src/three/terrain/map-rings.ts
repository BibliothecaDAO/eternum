import { underworldLight } from "../materials/figure-light";
import { MAP_RING_EDGES } from "./ring-edges";
import { FELT_CENTER } from "@bibliothecadao/eternum";
import { expeditionCenter, expeditionDepth, type ExpeditionRules } from "@bibliothecadao/eternum/expeditions";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { LAYER_PLACES, type MapLayer } from "@bibliothecadao/types";
import { BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils, Mesh, Vector2, Vector3 } from "three";
import { If, max, uniform, vec2, vec3 } from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { mapAnimationTime } from "../effects/endgame/state";
import { terrainDetailTile } from "./terrain-detail-tile";
import { attribute, positionWorld, smoothstep, texture, mix } from "three/tsl";
import { readCameraView } from "../scenes/worldmap-camera-view";
import { worldHexToWorld, worldOrigin } from "../world-origin";
import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { settledGraphics } from "../render-profile";

const { RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
const SQRT3 = Math.sqrt(3);
const HEX_RADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / SQRT3;

export const MAP_RINGS = {
  on: uniform(0, "float"),
  centre: uniform(new Vector2()),
  gust: uniform(new Vector3(0, 0, -10)),
  traveller: uniform(new Vector3(0, 0, -10)),
};

export function placeMapRings(rings: typeof MAP_RINGS, lines: Mesh, rules: ExpeditionRules | null): void {
  underworldLight.value = 0;
  rings.on.value = 0;
  lines.visible = false;
  if (!rules) return;
  const origin = worldOrigin();
  const centre = expeditionCenter(rules, { col: origin.col + FELT_CENTER(), row: origin.row + FELT_CENTER() });
  const place = LAYER_PLACES[expeditionDepth(rules, { y: centre.row }) as MapLayer] ?? "surface";
  underworldLight.value = place === "surface" ? 0 : 1;
  if (place === "deep") return;
  const at = worldHexToWorld(centre.col - FELT_CENTER(), centre.row - FELT_CENTER());

  rings.on.value = 1;
  rings.centre.value.set(at.x, at.z);
  lines.position.set(at.x, LINE_LIFT, at.z);
  lines.visible = true;
}

const LINE_LIFT = 0.02;
const LINE_RENDER_ORDER = 3;

export function createRingLines() {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const across = attribute("bank", "float");
  const grain = texture(
    terrainDetailTile(),
    positionWorld.xz.mul(0.27).add(vec2(mapAnimationTime.mul(0.024), mapAnimationTime.mul(-0.035))),
  ).g;
  const { traveller } = MAP_RINGS;
  const passing = smoothstep(1.45, 0, positionWorld.xz.sub(traveller.xy).length()).mul(
    smoothstep(0.55, 0, mapAnimationTime.sub(traveller.z).abs()),
  );
  const edge = darkLimit(across, passing, grain);
  material.colorNode = edge.tint;
  material.opacityNode = edge.cover;
  const lines = new Mesh(ringLinesGeometry(), material);
  lines.name = "map-ring-lines";
  lines.renderOrder = LINE_RENDER_ORDER;
  lines.raycast = () => {};

  return lines;
}
function darkLimit(across: Node<"float">, passing: Node<"float">, grain: Node<"float">) {
  const offset = positionWorld.xz.sub(MAP_RINGS.centre);
  const time = mapAnimationTime;
  const low = settledGraphics()?.profile.paintedNoise;
  const tide = low ? grain : texture(terrainDetailTile(), offset.mul(0.1).add(vec2(time.mul(0.022), 0))).g;
  const strands = low ? grain : texture(terrainDetailTile(), offset.mul(0.23).sub(vec2(0, time.mul(0.045)))).g;
  const torn = tide.sub(0.5).mul(0.64).add(strands.sub(0.5).mul(0.28));
  const mouth = across.sub(torn).sub(passing.mul(0.38));
  const width = tide.mul(0.42).add(0.08);
  const brink = smoothstep(0.1, 0.015, mouth.add(width).abs());
  const veins = smoothstep(0.11, 0.01, mouth.sub(strands.mul(0.65)).abs());
  const gap = smoothstep(width.add(0.29), width.mul(0.55), mouth.abs());
  const tips = smoothstep(0.52, 0.77, strands.add(passing.mul(0.32)));
  const rim = brink.mul(tips.add(0.7)).add(veins.mul(tips)).add(gap.mul(tips).mul(0.36));
  const glimmer = mix(vec3(0.15), vec3(0.55), passing);
  const tint = mix(vec3(0.0004), glimmer, rim.mul(0.65).add(passing.mul(veins)).min(1));
  const cover = gap
    .mul(0.95)
    .add(veins.mul(0.38))
    .add(brink.mul(0.4))
    .min(1)
    .mul(smoothstep(1, 0.68, across.abs()));
  return { tint, cover };
}

function ringLinesGeometry() {
  const positions: number[] = [],
    bank: number[] = [];
  for (const { from, to, dark } of MAP_RING_EDGES) {
    if (!dark) continue;
    for (const face of [-1, 1]) {
      for (const [corner, away] of [
        [from, 0],
        [to, 0],
        [to, face],
        [from, 0],
        [to, face],
        [from, face],
      ] as const) {
        const { x, y } = corner.at(away * 0.78);
        positions.push(x, 0, y);
        bank.push(away);
      }
    }
  }
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("bank", new Float32BufferAttribute(bank, 1));
}

export const LAST_RINGED_STEP = RING_COUNT * RING_WIDTH_STEPS + 0.5;
export const darkInView = uniform(0).onFrameUpdate(() => {
  const view = readCameraView();
  if (!view || !MAP_RINGS.on.value) return 0;
  const { x, y } = MAP_RINGS.centre.value;
  const steps = Math.hypot(view.target.x - x, view.target.z - y) / TERRAIN_HEX_HORIZONTAL_SPACING;
  return MathUtils.smoothstep(steps, LAST_RINGED_STEP - RING_WIDTH_STEPS * 2, LAST_RINGED_STEP - RING_WIDTH_STEPS);
});

const TILE_REACH_STEPS = 2 / 3;

const stepsOut = (q: Node<"float">, r: Node<"float">) => max(q.abs(), r.abs(), q.add(r).abs());

export function stepsToTheDark(at: Node<"vec2">): Node<"float"> {
  const offset = at.sub(MAP_RINGS.centre).div(HEX_RADIUS).toVar();
  const exact = vec2(offset.x.mul(SQRT3 / 3).sub(offset.y.div(3)), offset.y.mul(2 / 3)).toVar();
  const steps = stepsOut(exact.x, exact.y).sub(LAST_RINGED_STEP).toVar();
  If(steps.abs().lessThan(TILE_REACH_STEPS), () => {
    const { q, r } = tileOf(exact);
    steps.assign(stepsOut(q, r).greaterThan(LAST_RINGED_STEP).select(steps.max(0.001), steps.min(-0.001)));
  });
  return steps;
}

function tileOf(at: Node<"vec2">) {
  const exact = vec3(at.x, at.y, at.x.add(at.y).negate()).toVar();
  const whole = exact.round().toVar();
  const error = whole.sub(exact).abs().toVar();
  const fixQ = error.x.greaterThan(error.y).and(error.x.greaterThan(error.z));
  const fixR = fixQ.not().and(error.y.greaterThan(error.z));
  const q = fixQ.select(whole.y.add(whole.z).negate(), whole.x).toVar();
  const r = fixR.select(whole.x.add(whole.z).negate(), whole.y).toVar();
  return { q, r };
}

function distanceInSteps(x: number, z: number) {
  const centre = MAP_RINGS.centre.value;
  const dx = Math.abs(x - centre.x) / HEX_RADIUS;
  const dz = Math.abs(z - centre.y) / HEX_RADIUS;
  return Math.max(dx / SQRT3 + dz / 3, (dz * 2) / 3);
}

export function ringExposure(x: number, z: number) {
  if (!MAP_RINGS.on.value) return 0;
  return exposureAtStep(distanceInSteps(x, z));
}

function exposureAtStep(steps: number) {
  const ring = MathUtils.clamp(Math.floor((steps - 0.5) / RING_WIDTH_STEPS), 0, RING_COUNT - 1);
  const outward = ring / (RING_COUNT - 1);
  return underworldLight.value ? 1 - outward : outward;
}

export function crossRings(before: number, position: { x: number; z: number }) {
  const { on, traveller, gust } = MAP_RINGS;
  if (!on.value) return;
  const { x, z } = position;
  const steps = distanceInSteps(x, z);
  if (Math.abs(steps - LAST_RINGED_STEP) <= 1) traveller.value.set(x, z, mapAnimationTime.value);
  if (exposureAtStep(steps) > before) gust.value.set(x, z, mapAnimationTime.value);
}

export function windyCell(x: number, z: number, radius: number, gust = false) {
  const steps = distanceInSteps(x, z);
  const margin = (radius * TILE_REACH_STEPS) / HEX_RADIUS;
  const near = steps - margin;
  const far = steps + margin;
  return (
    near < LAST_RINGED_STEP &&
    (underworldLight.value ? near < LAST_RINGED_STEP - RING_WIDTH_STEPS + 1 : gust || far > RING_WIDTH_STEPS - 1)
  );
}

export function ringLight(atWorld: Node<"vec2">) {
  const at = atWorld.sub(MAP_RINGS.centre).div(HEX_RADIUS);
  const steps = stepsOut(at.x.div(SQRT3).sub(at.y.div(3)), at.y.mul(2 / 3));
  const line = at.y.add(at.x.mul(0.18));
  const reach = steps.add(line.mul(1.3).sin().mul(0.21));
  const band = (n: number) => smoothstep(n * RING_WIDTH_STEPS - 0.22, n * RING_WIDTH_STEPS + 1.22, reach);
  const outward = band(1).add(band(2)).mul(0.5);
  return { steps, danger: mix(outward, outward.oneMinus(), underworldLight).mul(MAP_RINGS.on) };
}
