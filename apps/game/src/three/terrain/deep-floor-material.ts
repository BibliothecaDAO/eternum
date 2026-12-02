import type Node from "three/src/nodes/core/Node.js";
import { Vector2, Vector4 } from "three";
import {
  atan,
  color,
  float,
  fwidth,
  max,
  mix,
  normalLocal,
  normalWorld,
  positionWorld,
  smoothstep,
  step,
  texture,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";
import { applyEndgameFrost } from "../effects/endgame/field";
import { mapAnimationTime } from "../effects/endgame/state";
import palette from "./deep-palette.json";
import { cellHash } from "./terrain-cell-hash";
import { terrainDetailTile } from "./terrain-detail-tile";
import { DEEP_MIST, layerFloorAir, mistColour } from "./terrain-mist-node";

const SQRT3 = Math.sqrt(3);

export const DEEP_PALETTE: Readonly<Record<keyof typeof palette, string>> = palette;

export const deepFloorUniforms = () => ({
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
  const ground = mix(stone.colour.mul(0.5), inlaid, top);
  const air = layerFloorAir(positionWorld.xz, DEEP_MIST);
  const clinging = air.sheets.add(zone.raw.mul(0.2)).add(air.haze.mul(0.85)).min(0.9);
  const aired = mix(ground, air.colour, clinging.mul(top)).add(air.flash.mul(top));
  const edge = edgeFade(hex, floor);
  material.colorNode = applyEndgameFrost(aired.mul(edge.oneMinus()));
  material.roughnessNode = stone.roughness;
  material.normalNode = transformNormalToView(
    normalLocal.add(vec3(stone.slope.x.negate(), 0, stone.slope.y.negate()).mul(top)).normalize(),
  );
  const light = ringLight(hex, floor, inlay).add(stone.glow).mul(top);
  material.emissiveNode = mix(light, mistColour(edge.greaterThan(0).select(1, 0), DEEP_MIST), edge);
  return material;
}

type ArenaHex = {
  distance: Node<"float">;
  norm: Node<"float">;
  local: Node<"vec2">;
  offset: Node<"vec2">;
  q: Node<"float">;
  r: Node<"float">;
};

function arenaHex(offset: Node<"vec2">): ArenaHex {
  const q = offset.x.mul(SQRT3 / 3).sub(offset.y.mul(1 / 3));
  const r = offset.y.mul(2 / 3);
  const s = q.negate().sub(r);
  const roundQ = q.round();
  const roundR = r.round();
  const roundS = s.round();
  const missQ = roundQ.sub(q).abs();
  const missR = roundR.sub(r).abs();
  const missS = roundS.sub(s).abs();
  const fixQ = missQ.greaterThan(missR).and(missQ.greaterThan(missS));
  const fixR = fixQ.not().and(missR.greaterThan(missS));
  const cellQ = fixQ.select(roundR.negate().sub(roundS), roundQ);
  const cellR = fixR.select(roundQ.negate().sub(roundS), roundR);
  const center = vec2(cellQ.add(cellR.mul(0.5)).mul(SQRT3), cellR.mul(1.5));
  return {
    distance: max(cellQ.abs(), cellR.abs(), cellQ.add(cellR).abs()),
    norm: max(q.abs(), r.abs(), s.abs()),
    local: offset.sub(center),
    offset,
    q: cellQ,
    r: cellR,
  };
}

type ArenaZone = {
  worth: Node<"float">;
  band: Node<"float">;
  wave: Node<"float">;
  raw: Node<"float">;
  road: Node<"float">;
};

type ArenaStone = { colour: Node<"vec3">; glow: Node<"vec3">; roughness: Node<"float">; slope: Node<"vec2"> };

type BandLook = { colour: Node<"vec3">; glow: Node<"vec3">; roughness: Node<"float"> };

const counted = (rings: Node<"float">[]): Node<"float"> => rings.reduce((count, next) => count.add(next));

function arenaZone(hex: ArenaHex, floor: DeepFloorUniforms): ArenaZone {
  const last = anyRing(floor, (radius) => radius);
  const opened = counted(ringRadii(floor).map((radius) => radius.greaterThan(0).select(float(1), float(0))));
  const band = counted(
    ringRadii(floor).map((radius) =>
      radius.greaterThan(0).and(hex.distance.greaterThan(radius)).select(float(1), float(0)),
    ),
  );
  return {
    worth: smoothstep(last.max(1), 0, hex.norm),
    band,
    wave: hex.norm.div(last.max(1)),
    raw: step(opened.sub(1.5), band),
    road: anyRing(floor, (radius) => hex.distance.equal(radius).select(float(1), float(0))),
  };
}

function arenaStone(hex: ArenaHex, zone: ArenaZone): ArenaStone {
  const detail = texture(terrainDetailTile(), hex.offset.mul(0.4)).level(float(0));
  const crack = smoothstep(0.3, 0.06, detail.r);
  const tone = cellHash(vec2(hex.q, hex.r), 0x9e3779b9)
    .mul(0.18)
    .add(0.91)
    .mul(mix(0.85, 1.05, zone.worth));
  const pulse = mapAnimationTime.mul(0.7).add(hex.q.mul(1.3)).add(hex.r.mul(0.7)).sin().mul(0.35).add(0.65);
  const vein = smoothstep(0.975, 0.995, veinField(hex.offset.mul(0.6), detail.g));
  const settled = spectrumLook(zone, { crack, vein, pulse });
  const raw = rawLook(hex, crack, pulse);
  const look = (part: keyof BandLook) => mix(settled[part], raw[part], zone.raw) as unknown as Node<"vec3">;
  const paved = mix(look("colour"), color(DEEP_PALETTE.road), zone.road);
  const cracked = paved.mul(crack.mul(zone.road.oneMinus().mul(0.55).add(0.2)).oneMinus());
  const colour = cracked.mul(tone).mul(tileJoint(hex.local).mul(0.65).add(0.35));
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

type Grain = { crack: Node<"float">; vein: Node<"float">; pulse: Node<"float"> };

const SPECTRUM = [DEEP_PALETTE.marble, DEEP_PALETTE.amethyst, DEEP_PALETTE.sapphire, DEEP_PALETTE.rose] as const;

function spectrumLook(zone: ArenaZone, { crack, vein, pulse }: Grain): BandLook {
  const heart = step(zone.band, 0.5);
  const heartStone = mix(color(DEEP_PALETTE.marble), color(DEEP_PALETTE.gold), vein.mul(0.55));
  const glints = color(DEEP_PALETTE.crystal).mul(crack.pow(2).mul(pulse).mul(0.35));
  return {
    colour: mix(spectrum(zone.wave), heartStone, heart) as unknown as Node<"vec3">,
    glow: mix(glints, color(DEEP_PALETTE.gold).mul(vein.mul(0.12)), heart) as unknown as Node<"vec3">,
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

function rawLook(hex: ArenaHex, crack: Node<"float">, pulse: Node<"float">): BandLook {
  const patch = hex.offset.x.mul(0.31).add(hex.offset.y.mul(0.23).sin().mul(2)).sin().mul(0.5).add(0.5);
  const seeping = smoothstep(0.5, 0.7, patch);
  return {
    colour: color(DEEP_PALETTE.rubble) as unknown as Node<"vec3">,
    glow: color(DEEP_PALETTE.fissure).mul(crack.pow(2).mul(seeping).mul(pulse).mul(0.9)) as unknown as Node<"vec3">,
    roughness: float(0.9),
  };
}

function veinField(offset: Node<"vec2">, grain: Node<"float">): Node<"float"> {
  return float(1).sub(offset.x.mul(1.3).add(offset.y.mul(0.9).sin().mul(2.3)).add(grain.mul(2)).sin().abs());
}

function tileJoint(local: Node<"vec2">): Node<"float"> {
  const edge = max(local.x.abs(), local.dot(vec2(0.5, SQRT3 / 2)).abs(), local.dot(vec2(-0.5, SQRT3 / 2)).abs());
  return smoothstep(0.035, 0.075, float(SQRT3 / 2).sub(edge));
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
