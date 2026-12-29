import type Node from "three/src/nodes/core/Node.js";
import { Vector2, Vector4 } from "three";
import {
  atan,
  cameraPosition,
  color,
  float,
  fwidth,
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
import { mapAnimationTime } from "../effects/endgame/state";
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

const anyRing = (floor: DeepFloorUniforms, each: (radius: Node<"float">) => Node<"float">): Node<"float"> =>
  ringRadii(floor)
    .map(each)
    .reduce((found, next) => found.max(next));

export function createDeepFloorMaterial(floor: DeepFloorUniforms): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  material.name = "terrain-deep-floor";
  const hex = arenaHex(positionWorld.xz.sub(floor.center));
  const top = smoothstep(0.5, 0.9, normalWorld.y);
  const zone = arenaZone(hex, floor);
  const stone = arenaStone(hex, zone);
  const inlay = ringInlays(hex, floor);
  const inlaid = mix(stone.colour, color(DEEP_PALETTE.ivory), inlay.mul(0.6));
  const bed = sunkenFloor(hex, zone, inlaid);
  const ground = mix(stone.colour.mul(0.5), bed, top);
  const air = layerFloorAir(positionWorld.xz, DEEP_MIST);
  const clinging = air.sheets.add(zone.raw.mul(0.2)).add(air.haze.mul(0.85)).min(0.9);
  const aired = mix(ground, air.colour, clinging.mul(top)).add(air.flash.mul(top));
  const edge = edgeFade(hex, floor);
  material.colorNode = aired.mul(edge.oneMinus());
  material.roughnessNode = stone.roughness;
  material.normalNode = transformNormalToView(
    normalLocal.add(vec3(stone.slope.x.negate(), 0, stone.slope.y.negate()).mul(top)).normalize(),
  );
  const light = ringLight(hex, floor, inlay).add(stone.glow).mul(top);
  material.emissiveNode = mix(light, mistColour(edge.greaterThan(0).select(1, 0), mistTileLine(), DEEP_MIST), edge);
  return material;
}

type ArenaHex = { norm: Node<"float">; offset: Node<"vec2"> };

function arenaHex(offset: Node<"vec2">): ArenaHex {
  const q = offset.x.mul(SQRT3 / 3).sub(offset.y.mul(1 / 3));
  const r = offset.y.mul(2 / 3);
  return { norm: max(q.abs(), r.abs(), q.add(r).abs()), offset };
}

type ArenaZone = {
  wave: Node<"float">;
  raw: Node<"float">;
  road: Node<"float">;
};

type ArenaStone = { colour: Node<"vec3">; glow: Node<"vec3">; roughness: Node<"float">; slope: Node<"vec2"> };

type BandLook = { colour: Node<"vec3">; glow: Node<"vec3">; roughness: Node<"float"> };

function arenaZone(hex: ArenaHex, floor: DeepFloorUniforms): ArenaZone {
  const last = anyRing(floor, (radius) => radius);
  return {
    wave: hex.norm.div(last.max(1)),
    raw: smoothstep(last.sub(6.5), last.sub(2.5), hex.norm),
    road: anyRing(floor, (radius) => smoothstep(0.72, 0.08, hex.norm.sub(radius).abs())),
  };
}

function arenaStone(hex: ArenaHex, zone: ArenaZone): ArenaStone {
  const detail = texture(terrainDetailTile(), hex.offset.mul(0.4)).level(float(0));
  const crack = smoothstep(0.3, 0.06, detail.r);
  const tone = detail.g.mul(0.38).add(0.8);
  const vein = smoothstep(0.9, 0.99, veinField(hex.offset.mul(0.6), detail.g));
  const settled = spectrumLook(zone.wave.add(detail.g.sub(0.5).mul(0.18)), crack, vein);
  const raw = rawLook(hex, crack);
  const look = (part: keyof BandLook) => mix(settled[part], raw[part], zone.raw) as unknown as Node<"vec3">;
  const paved = mix(look("colour"), color(DEEP_PALETTE.road), zone.road.mul(0.38));
  const cracked = paved.mul(crack.mul(zone.road.oneMinus().mul(0.55).add(0.2)).oneMinus());
  const colour = cracked.mul(tone);
  const relief = vec2(detail.b.sub(0.5), detail.a.sub(0.5)).mul(
    zone.road.mul(-0.6).add(1).mul(zone.raw.mul(0.3).add(0.5)),
  );
  return {
    colour: colour as unknown as Node<"vec3">,
    glow: look("glow").mul(zone.road.oneMinus()) as unknown as Node<"vec3">,
    roughness: mix(look("roughness") as unknown as Node<"float">, float(0.5), zone.road),
    slope: relief,
  };
}

const WELL = { island: 1.15, inner: 1.9, outer: 3.8, lip: 5.3 };
const SPECTRUM = [DEEP_PALETTE.marble, DEEP_PALETTE.amethyst, DEEP_PALETTE.sapphire, DEEP_PALETTE.rose] as const;

export function deepFloorTint(distance: number, floor: DeepFloorUniforms): string {
  const { x, y, z, w } = floor.ringRadii.value;
  const last = Math.max(x, y, z, w);
  if (distance === x || distance === y || distance === z || distance === w) return DEEP_PALETTE.gold;
  if (distance <= WELL.island) return DEEP_PALETTE.marble;
  if (distance >= WELL.inner && distance <= WELL.outer) return DEEP_PALETTE.abyss;
  if (distance > last) return DEEP_PALETTE.rubble;
  return SPECTRUM[Math.round((distance / last) * (SPECTRUM.length - 1))]!;
}

function spectrumLook(wave: Node<"float">, crack: Node<"float">, vein: Node<"float">): BandLook {
  const heart = smoothstep(0.46, 0.24, wave);
  const heartStone = mix(color(DEEP_PALETTE.marble), color(DEEP_PALETTE.gold), vein.mul(0.85));
  const glints = color(DEEP_PALETTE.crystal).mul(crack.pow(2).mul(0.25));
  return {
    colour: mix(spectrum(wave), heartStone, heart) as unknown as Node<"vec3">,
    glow: mix(glints, color(DEEP_PALETTE.gold).mul(vein.mul(0.48)), heart) as unknown as Node<"vec3">,
    roughness: mix(float(0.35), float(0.4), heart) as unknown as Node<"float">,
  };
}

function spectrum(at: Node<"float">): Node<"vec3"> {
  const span = SPECTRUM.length - 1;
  return SPECTRUM.slice(1).reduce<Node<"vec3">>(
    (colour, stop, index) =>
      mix(colour, color(stop), smoothstep(index, index + 1, at.mul(span))) as unknown as Node<"vec3">,
    color(SPECTRUM[0]) as unknown as Node<"vec3">,
  );
}

function rawLook(hex: ArenaHex, crack: Node<"float">): BandLook {
  const patch = hex.offset.x.mul(0.31).add(hex.offset.y.mul(0.23).sin().mul(2)).sin().mul(0.5).add(0.5);
  const seeping = smoothstep(0.5, 0.7, patch);
  return {
    colour: color(DEEP_PALETTE.rubble) as unknown as Node<"vec3">,
    glow: color(DEEP_PALETTE.fissure).mul(crack.pow(2).mul(seeping).mul(0.65)) as unknown as Node<"vec3">,
    roughness: float(0.9),
  };
}

function veinField(offset: Node<"vec2">, grain: Node<"float">): Node<"float"> {
  return float(1).sub(offset.x.mul(1.3).add(offset.y.mul(0.9).sin().mul(2.3)).add(grain.mul(2)).sin().abs());
}

function sunkenFloor(hex: ArenaHex, zone: ArenaZone, stone: Node<"vec3">) {
  const ray = positionWorld.sub(cameraPosition).normalize();
  const below = hex.offset.add(ray.xz.mul(float(1.85).div(ray.y.negate().max(0.4))));
  const grain = texture(terrainDetailTile(), hex.offset.mul(0.12)).g;
  const angle = atan(hex.offset.y, hex.offset.x);
  const spiral = hex.norm.mul(-0.81).add(angle.mul(6)).add(grain.mul(1.5));
  const split = smoothstep(0.33, 0.92, spiral.sin());
  const well = smoothstep(WELL.lip, WELL.outer, hex.norm).mul(smoothstep(WELL.island, WELL.inner, hex.norm));
  const crack = split.mul(0.65).max(well).mul(zone.road.oneMinus());
  const whirl = below.length().mul(3.2).add(atan(below.y, below.x).mul(5));
  const steps = smoothstep(0.62, 1, whirl.sin());
  const depth = texture(terrainDetailTile(), below.mul(0.32));
  const gleam = vec3(color(DEEP_PALETTE.ember));
  const bottom = vec3(color(DEEP_PALETTE.abyss))
    .add(gleam.mul(steps.mul(depth.g).mul(0.44)))
    .add(gleam.mul(smoothstep(0.66, 0.81, depth.g)));
  const rim = smoothstep(0.18, 0, crack.sub(0.27).abs());
  const paved = stone.mul(grain.mul(0.47).add(0.73));
  return mix(paved, bottom, crack).add(gleam.mul(rim.mul(0.48)));
}

function ringLight(hex: ArenaHex, floor: DeepFloorUniforms, inlay: Node<"float">): Node<"vec3"> {
  const around = atan(hex.offset.y, hex.offset.x);
  const travel = smoothstep(0.75, 1, around.mul(3).sub(mapAnimationTime.mul(0.8)).add(hex.norm.mul(0.9)).sin());
  const newest = smoothstep(1.5, 0, hex.norm.sub(anyRing(floor, (radius) => radius)).abs());
  const flicker = mapAnimationTime.mul(7).add(around.mul(11)).sin().mul(0.5).add(0.5);
  const kindled = mix(float(1), flicker.mul(0.3).add(0.4), newest);
  const near = ringGlow(hex, floor);
  const heart = smoothstep(floor.ringRadii.x, 0, hex.norm);
  return color(DEEP_PALETTE.gold).mul(
    inlay.mul(travel.mul(1.4).add(0.9)).mul(kindled).add(near.mul(0.06)).add(heart.pow(2).mul(0.14)),
  ) as unknown as Node<"vec3">;
}

function inlayLine(distance: Node<"float">, width: number): Node<"float"> {
  const pixel = fwidth(distance);
  const half = max(float(width / 2), pixel.mul(0.75));
  return smoothstep(half.add(pixel), half, distance.abs());
}

function ringInlays(hex: ArenaHex, floor: DeepFloorUniforms): Node<"float"> {
  const line = (radius: Node<"float">) => inlayLine(hex.norm.sub(radius), 0.03);
  return anyRing(floor, line);
}

function ringGlow(hex: ArenaHex, floor: DeepFloorUniforms): Node<"float"> {
  const near = (radius: Node<"float">) => smoothstep(0.5, 0, hex.norm.sub(radius).abs());
  return anyRing(floor, near);
}

export function deepBeyondEdge(at: Node<"vec2">, floor: DeepFloorUniforms): Node<"float"> {
  return edgeFade(arenaHex(at.sub(floor.center)), floor);
}

function edgeFade(hex: ArenaHex, floor: DeepFloorUniforms): Node<"float"> {
  return smoothstep(floor.edgeFade.max(0.05), 0, floor.edgeRadius.sub(hex.norm));
}
