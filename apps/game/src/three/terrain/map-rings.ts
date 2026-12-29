import { MAP_RING_EDGES } from "./ring-edges";
import { FELT_CENTER } from "@bibliothecadao/eternum";
import { expeditionCenter, expeditionDepth, type ExpeditionRules } from "@bibliothecadao/eternum/expeditions";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { LAYER_PLACES, type MapLayer } from "@bibliothecadao/types";
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector2 } from "three";
import { Fn, If, max, uniform, vec2, vec3 } from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { mapAnimationTime, crossingLight } from "../effects/endgame/state";
import { terrainDetailTile } from "./terrain-detail-tile";
import { attribute, float, positionWorld, smoothstep, texture, mix } from "three/tsl";
import { DoubleSide } from "three";
import { worldHexToWorld, worldOrigin } from "../world-origin";
import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { shadowInMist } from "./terrain-mist-node";

const { RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
const SQRT3 = Math.sqrt(3);
const HEX_RADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / SQRT3;

export const MAP_RINGS = {
  frost: uniform(0),
  inward: uniform(0),
  on: uniform(0, "float"),
  centre: uniform(new Vector2()),
};

export function placeMapRings(rings: typeof MAP_RINGS, lines: Mesh, rules: ExpeditionRules | null): void {
  rings.on.value = 0;
  lines.visible = false;
  if (!rules) return;
  const origin = worldOrigin();
  const centre = expeditionCenter(rules, { col: origin.col + FELT_CENTER(), row: origin.row + FELT_CENTER() });
  const place = LAYER_PLACES[expeditionDepth(rules, { y: centre.row }) as MapLayer] ?? "surface";
  if (place === "deep") return;
  const at = worldHexToWorld(centre.col - FELT_CENTER(), centre.row - FELT_CENTER());

  rings.on.value = 1;
  rings.centre.value.set(at.x, at.z);
  rings.inward.value = place === "surface" ? 0 : 1;
  lines.position.set(at.x, LINE_LIFT, at.z);
  rings.frost.value = place === "hollow" ? 1 : 0;
  for (const child of lines.children) child.visible = child.name === "Landscape relief " + place;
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
  const tier = attribute("boundary", "float");
  const across = attribute("bank", "float");
  const edge = tier.greaterThan(2.5);
  const danger = edge.select(float(1), mix(tier.div(3), float(3).sub(tier).div(3), MAP_RINGS.inward));
  const flank = mix(across, across.negate(), MAP_RINGS.inward);
  const inner = danger.greaterThan(0.5).and(edge.not());
  const d = across.abs();
  const cross = crossingLight();
  const grain = texture(
    terrainDetailTile(),
    positionWorld.xz.mul(0.27).add(vec2(mapAnimationTime.mul(0.024), mapAnimationTime.mul(-0.035))),
  ).g;
  const raised = grain.sub(0.46).mul(1.3).add(danger.mul(0.44)).add(cross.mul(0.65));
  const spine = smoothstep(inner.select(float(0.088), float(0.074)), 0, d);
  const echo = smoothstep(0.055, 0, flank.sub(0.21).abs());
  const teeth = smoothstep(0.075, 0, d.sub(0.43).sub(grain.sub(0.5).mul(0.5)).abs());
  const heart = edge.select(spine.mul(0.4).add(teeth.mul(0.8)), inner.select(spine.add(echo), spine));

  const sparks = smoothstep(0.08, 0, raised.sub(d).abs()).mul(smoothstep(0.12, 0.42, raised));
  const fringe = smoothstep(raised.add(0.2), 0, d);
  const rim = mix(vec3(0.55, 0.36, 0.24), vec3(0.39, 0.62, 0.8), MAP_RINGS.frost);
  const wake = vec3(0.21, 0.12, 0.17);
  const base = vec3(0.025, 0.009, 0.038);
  const lit = mix(base, wake, fringe.mul(danger.add(0.34)).add(sparks.mul(0.25)));
  material.colorNode = mix(edge.select(mix(base, vec3(0.28, 0.12, 0.42), fringe), lit), rim, heart).add(
    vec3(1, 0.92, 0.76).mul(cross.mul(2.5)),
  );
  material.opacityNode = heart
    .mul(0.62)
    .add(smoothstep(0.23, 0.02, d).mul(0.27))
    .add(fringe.mul(0.26))
    .add(sparks.mul(0.14))
    .add(cross)
    .mul(smoothstep(1, 0.6, d))
    .clamp(0, 1);
  const hunger = darkLimit(across, cross);
  material.colorNode = edge.select(hunger.tint, material.colorNode);
  material.opacityNode = edge.select(hunger.cover, material.opacityNode);
  const lines = new Mesh(ringLinesGeometry(), material);
  lines.name = "map-ring-lines";
  lines.renderOrder = LINE_RENDER_ORDER;
  lines.raycast = () => {};

  return lines;
}
function darkLimit(across: Node<"float">, passing: Node<"float">) {
  const offset = positionWorld.xz.sub(MAP_RINGS.centre);
  const time = mapAnimationTime;
  const tide = texture(terrainDetailTile(), offset.mul(0.1).add(vec2(time.mul(0.022), 0))).g;
  const strands = texture(terrainDetailTile(), offset.mul(0.23).sub(vec2(0, time.mul(0.045)))).g;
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
    bank: number[] = [],
    boundary: number[] = [];
  for (const { from, to, ring } of MAP_RING_EDGES) {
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
        boundary.push(ring);
      }
    }
  }
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("bank", new Float32BufferAttribute(bank, 1))
    .setAttribute("boundary", new Float32BufferAttribute(boundary, 1));
}

export const mistOfTheDark = (
  shade: Node<"vec3">,
  at: Node<"vec2">,
  covered: Node<"float">,
  tileLine: Node<"float">,
): Node<"vec3"> =>
  Fn(() => {
    const shown = shade.toVar();
    If(MAP_RINGS.on.greaterThan(0), () => {
      const steps = stepsToTheDark(at);
      If(steps.greaterThan(0), () => {
        const shadow = shadowInMist(at.sub(MAP_RINGS.centre), steps, shown);
        const ground = vec3(0.002).add(shadow.mul(0.28));
        shown.assign(mix(ground, shadow, covered).add(tileLine.mul(0.001)));
      });
    });
    return shown;
  })();

const LAST_RINGED_STEP = RING_COUNT * RING_WIDTH_STEPS + 0.5;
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
