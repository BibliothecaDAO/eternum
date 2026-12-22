import { FELT_CENTER } from "@bibliothecadao/eternum";
import { expeditionCenter, expeditionDepth, type ExpeditionRules } from "@bibliothecadao/eternum/expeditions";
import { nativeRingConstants } from "@bibliothecadao/eternum/game-client";
import { LAYER_PLACES, type MapLayer } from "@bibliothecadao/types";
import { BufferGeometry, Color, Float32BufferAttribute, MathUtils, Mesh, MeshBasicMaterial, Vector2 } from "three";
import { Fn, If, max, uniform, vec2, vec3 } from "three/tsl";
import type Node from "three/src/nodes/core/Node.js";
import { groundMaterial } from "../managers/path-renderer";
import { worldHexToWorld, worldOrigin } from "../world-origin";
import { TERRAIN_HEX_HORIZONTAL_SPACING } from "./terrain-coordinates";
import { MIST_LOOKS, mistColourOf, type MistPlace } from "./terrain-mist-node";

const { RING_COUNT, RING_WIDTH_STEPS } = nativeRingConstants;
const SQRT3 = Math.sqrt(3);
const HEX_INRADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / 2;
const HEX_RADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / SQRT3;

interface RingLook {
  heart: string;
  glow: string;
  strength: number;
}

const RING_LINE = { strength: 0.5, width: 0.45 };
const DARK_LINE = { strength: 0.75, width: 0.85 };

const RING_LOOKS = {
  surface: { heart: MIST_LOOKS.surface.light, glow: MIST_LOOKS.surface.light, strength: RING_LINE.strength },
  veil: { heart: MIST_LOOKS.veil.light, glow: MIST_LOOKS.veil.light, strength: RING_LINE.strength },
  hollow: { heart: "#b8bcff", glow: "#5a50f0", strength: 0.75 },
} as const satisfies Record<Exclude<MistPlace, "deep">, RingLook>;

const DARK_LOOK = { mistLeft: 0.13, floor: vec3(0.0022, 0.0018, 0.0036), grid: 0.035 };

export const MAP_RINGS = {
  on: uniform(0, "float"),
  centre: uniform(new Vector2()),
  glow: uniform(new Color()),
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
  const look = RING_LOOKS[place];
  rings.on.value = 1;
  rings.centre.value.set(at.x, at.z);
  rings.glow.value.copy(mistColourOf(look.glow));
  paintRingLines(lines.geometry, look);
  lines.position.set(at.x, LINE_LIFT, at.z);
  lines.visible = true;
}

const LINE_LIFT = 0.02;
const LINE_RENDER_ORDER = 3;

export function createRingLines(): Mesh<BufferGeometry, MeshBasicMaterial> {
  const material = groundMaterial();
  material.opacity = 1;
  const lines = new Mesh(ringLinesGeometry(), material);
  lines.name = "map-ring-lines";
  lines.renderOrder = LINE_RENDER_ORDER;
  lines.raycast = () => {};
  return lines;
}

function paintRingLines(geometry: BufferGeometry, look: RingLook): void {
  if (geometry.userData.look === look) return;
  geometry.userData.look = look;
  const { heart, glow, strength } = look;
  const light = geometry.getAttribute("ringLight");
  const dark = geometry.getAttribute("ringDark");
  const painted = geometry.getAttribute("color");
  const [inner, outer, colour] = [mistColourOf(heart), mistColourOf(glow), new Color()];
  for (let vertex = 0; vertex < painted.count; vertex++) {
    const lit = light.getX(vertex);
    const { r, g, b } = colour.lerpColors(outer, inner, lit ** 3);
    painted.setXYZW(vertex, r, g, b, lit ** 1.8 * (dark.getX(vertex) ? DARK_LINE.strength : strength));
  }
  painted.needsUpdate = true;
}

const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;
type Tile = readonly [q: number, r: number];

const beside = ([q, r]: Tile, side: number): Tile => {
  const [sideQ, sideR] = SIDES[(side + 6) % 6];
  return [q + sideQ, r + sideR];
};
const stepsFromCentre = ([q, r]: Tile) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
const middleOfTile = ([q, r]: Tile) => new Vector2((q + r / 2) * SQRT3 * HEX_RADIUS, r * 1.5 * HEX_RADIUS);

function tilesAtSteps(steps: number): Tile[] {
  const across = Array.from({ length: steps * 2 + 1 }, (_, index) => index - steps);
  return across.flatMap((q) => across.map((r): Tile => [q, r])).filter((tile) => stepsFromCentre(tile) === steps);
}

const FADE_STRIPS = 6;

function ringLinesGeometry(): BufferGeometry {
  const positions: number[] = [];
  const light: number[] = [];
  const dark: number[] = [];
  for (let ring = 1; ring <= RING_COUNT; ring++) {
    const lastSteps = ring * RING_WIDTH_STEPS;
    const outside = (tile: Tile) => stepsFromCentre(tile) > lastSteps;
    const reach = (ring === RING_COUNT ? DARK_LINE : RING_LINE).width / HEX_INRADIUS;
    for (const tile of tilesAtSteps(lastSteps)) {
      for (let side = 0; side < 6; side++) {
        if (!outside(beside(tile, side))) continue;
        const [from, to] = [side - 1, side + 1].map((next) => lineCorner(tile, side, next, outside));
        for (const face of [-1, 1]) {
          for (let strip = 0; strip < FADE_STRIPS; strip++) {
            const [near, far] = [strip / FADE_STRIPS, (strip + 1) / FADE_STRIPS];
            for (const [corner, away] of [
              [from, near],
              [to, near],
              [to, far],
              [from, near],
              [to, far],
              [from, far],
            ] as const) {
              const { x, y } = corner.at(face * away * reach);
              positions.push(x, 0, y);
              light.push(1 - MathUtils.smoothstep(away, 0, 1));
              dark.push(ring === RING_COUNT ? 1 : 0);
            }
          }
        }
      }
    }
  }
  return new BufferGeometry()
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("color", new Float32BufferAttribute(new Float32Array(light.length * 4), 4))
    .setAttribute("ringLight", new Float32BufferAttribute(light, 1))
    .setAttribute("ringDark", new Float32BufferAttribute(dark, 1));
}

function lineCorner(tile: Tile, side: number, nextSide: number, outside: (tile: Tile) => boolean) {
  const inner = middleOfTile(tile);
  const outer = middleOfTile(beside(tile, side));
  const third = middleOfTile(beside(tile, nextSide));
  const on = inner.clone().add(outer).add(third).divideScalar(3);
  const outward = outside(beside(tile, nextSide)) ? on.clone().sub(inner) : outer.clone().sub(on);
  return { at: (across: number) => on.clone().addScaledVector(outward, across) };
}

export const mistOfTheDark = (
  shade: Node<"vec3">,
  at: Node<"vec2">,
  covered: Node<"float">,
  tileLine: Node<"float">,
): Node<"vec3"> =>
  Fn(() => {
    const shown = shade.toVar();
    If(MAP_RINGS.on.greaterThan(0).and(covered.greaterThan(0.01)), () => {
      If(stepsToTheDark(at).greaterThan(0), () => {
        shown.assign(
          shown.mul(DARK_LOOK.mistLeft).add(DARK_LOOK.floor).add(MAP_RINGS.glow.mul(tileLine).mul(DARK_LOOK.grid)),
        );
      });
    });
    return shown;
  })();

const LAST_RINGED_STEP = RING_COUNT * RING_WIDTH_STEPS + 0.5;
const TILE_REACH_STEPS = 2 / 3;

const stepsOut = (q: Node<"float">, r: Node<"float">) => max(q.abs(), r.abs(), q.add(r).abs());

function stepsToTheDark(at: Node<"vec2">): Node<"float"> {
  const offset = at.sub(MAP_RINGS.centre).div(HEX_RADIUS).toVar();
  const exact = vec2(offset.x.mul(SQRT3 / 3).sub(offset.y.div(3)), offset.y.mul(2 / 3)).toVar();
  const steps = stepsOut(exact.x, exact.y).sub(LAST_RINGED_STEP).toVar();
  If(steps.abs().lessThan(TILE_REACH_STEPS), () => {
    const { q, r } = tileOf(exact);
    steps.assign(stepsOut(q, r).sub(LAST_RINGED_STEP));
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
