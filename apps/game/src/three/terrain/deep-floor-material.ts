import type Node from "three/src/nodes/core/Node.js";
import { Vector2, Vector4 } from "three";
import {
  color,
  float,
  max,
  mix,
  normalLocal,
  normalWorld,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import palette from "./deep-palette.json";
import { terrainDetailTile } from "./terrain-detail-tile";
import { DEEP_MIST, layerFloorAir, mistColour, mistTileLine } from "./terrain-mist-node";

const SQRT3 = Math.sqrt(3);

export const DEEP_PALETTE: Readonly<Record<keyof typeof palette, string>> = palette;

const deepFloorUniforms = () => ({
  center: uniform(new Vector2()),
  ringRadii: uniform(new Vector4(-1, -1, -1, -1)),
  edgeRadius: uniform(36.5),
  edgeFade: uniform(8),
});

export type DeepFloorUniforms = ReturnType<typeof deepFloorUniforms>;

export const DEEP_FLOOR = deepFloorUniforms();

export function writeDeepFloorZones(floor: DeepFloorUniforms, bounds: { ringRadii: number[] }): void {
  const [first, second, third, fourth, ...beyond] = bounds.ringRadii;
  if (beyond.length) throw new Error(`The floor draws four ring radii, not ${bounds.ringRadii.length}`);
  floor.ringRadii.value.set(first ?? -1, second ?? -1, third ?? -1, fourth ?? -1);
}

const ringRadii = (floor: DeepFloorUniforms) => [
  floor.ringRadii.x,
  floor.ringRadii.y,
  floor.ringRadii.z,
  floor.ringRadii.w,
];

const STONE = [
  DEEP_PALETTE.worn,
  DEEP_PALETTE.smooth,
  DEEP_PALETTE.rough,
  DEEP_PALETTE.weathered,
  DEEP_PALETTE.rubble,
] as const;

export function deepFloorTint(distance: number, floor: DeepFloorUniforms): string {
  const radii = floor.ringRadii.value;
  let band = 0;
  for (let i = 0; i < 4; i++) {
    const radius = radii.getComponent(i);
    if (radius === distance) return DEEP_PALETTE.gold;
    if (radius > 0 && distance > radius) band++;
  }
  return STONE[band]!;
}

export function createDeepFloorMaterial(floor: DeepFloorUniforms): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
  material.name = "terrain-deep-floor";
  const hex = arenaHex(positionWorld.xz.sub(floor.center));
  const top = smoothstep(0.5, 0.9, normalWorld.y);
  const stone = ringRadii(floor).reduce<Node<"vec3">>((bed, radius, i) => {
    const next = radius.greaterThan(0).select(smoothstep(radius.sub(0.65), radius.add(0.65), hex.norm), 0);
    return mix(bed, color(STONE[i + 1]!).rgb, next);
  }, color(STONE[0]).rgb);
  const detail = texture(terrainDetailTile(), hex.offset.mul(0.25)).level(float(0));
  const high = smoothstep(0.08, 0.55, detail.r);
  const worn = smoothstep(0, max(1, floor.ringRadii.x.mul(1.7)), hex.norm).oneMinus();
  const cuts = high.oneMinus().mul(worn.mul(0.7).oneMinus());
  const slab = stone.mul(detail.g.mul(0.24).add(0.9)).mul(cuts.mul(0.24).oneMinus());
  const ground = slab.mul(top.mul(0.5).add(0.5));
  const air = layerFloorAir(positionWorld.xz, DEEP_MIST);
  const clinging = air.sheets.add(air.haze.mul(0.6)).min(0.65);
  const aired = mix(ground, air.colour, clinging.mul(top));
  const edge = edgeFade(hex, floor);
  material.colorNode = aired.mul(edge.oneMinus());
  material.roughnessNode = float(0.9).sub(worn.mul(0.24));
  const relief = vec2(detail.b.sub(0.5), detail.a.sub(0.5)).mul(worn.mul(-0.17).add(0.24));
  material.normalNode = transformNormalToView(
    normalLocal.add(vec3(relief.x.negate(), 0, relief.y.negate()).mul(top)).normalize(),
  );
  const pool = hex.offset.dot(hex.offset).mul(-0.09).exp();
  const light = color(DEEP_PALETTE.hearth)
    .rgb.mul(pool.mul(0.14).add(cuts.mul(worn).mul(0.018)))
    .mul(top);
  material.emissiveNode = mix(light, mistColour(edge.greaterThan(0).select(1, 0), mistTileLine(), DEEP_MIST), edge);
  return material;
}

type ArenaHex = { norm: Node<"float">; offset: Node<"vec2"> };

function arenaHex(offset: Node<"vec2">): ArenaHex {
  const q = offset.x.mul(SQRT3 / 3).sub(offset.y.mul(1 / 3));
  const r = offset.y.mul(2 / 3);
  return { norm: max(q.abs(), r.abs(), q.add(r).abs()), offset };
}

export function deepBeyondEdge(at: Node<"vec2">, floor: DeepFloorUniforms): Node<"float"> {
  return edgeFade(arenaHex(at.sub(floor.center)), floor);
}

function edgeFade(hex: ArenaHex, floor: DeepFloorUniforms): Node<"float"> {
  return smoothstep(floor.edgeFade.max(0.05), 0, floor.edgeRadius.sub(hex.norm));
}
