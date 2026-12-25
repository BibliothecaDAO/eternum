import { BiomeType, BiomeTypeToId, getNeighborHexes } from "@bibliothecadao/types/terrain";
import { Color, DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  Fn,
  If,
  abs,
  atan,
  cos,
  dFdx,
  dFdy,
  exp2,
  sin,
  floor,
  clamp,
  dot,
  float,
  fwidth,
  int,
  ivec2,
  max,
  mix,
  mx_worley_noise_vec2,
  select,
  smoothstep,
  step,
  struct,
  textureLoad,
  uniform,
  uniformArray,
  vec2,
  vec3,
} from "three/tsl";

import { atCorners } from "../corner-shading";
import { groundFractalNoise, groundNoise } from "./ground-noise";
import { tufts, type Relief } from "./ground-tufts";
import { EVERY_LAYER_BIOME, LAYER_BIOME_LOOKS, type LayerBiome } from "./layer-biomes";
import { BIOMES_BY_ID, BIOME_MAP_SIZE, groundNumber } from "./terrain-biome-map";
import { TERRAIN_WATER_LEVEL } from "./terrain-water";
import { TERRAIN_HEX_HORIZONTAL_SPACING, TERRAIN_HEX_VERTICAL_SPACING } from "./terrain-coordinates";
import { nearestHexLocalPosition } from "./terrain-hex-node";
import { VILLAGE_CELL, VILLAGE_PAVED, type TerrainVillageMap } from "./terrain-village-map";
import { VILLAGE_GATE_ROAD, VILLAGE_PATH } from "./village-lanes";
import { terrainBiomeTones, type TerrainGround } from "./terrain-palette";

const GroundSurface = struct({
  albedo: "vec3",
  slope: "vec2",
  gloss: "float",
  glow: "vec3",
  paved: "float",
  fromMiddle: "vec2",
});

export interface GroundSurfaceInput {
  biomeMap: Texture;
  villageMap: TerrainVillageMap | null;
  at: Node<"vec2">;
  world: Node<"vec3">;
  meshColour: Node<"vec3">;
  meshTint: Node<"vec3">;
  top: Node<"float">;
  climate: Node<"vec3">;
  time: Node<"float">;
  tuftRelief: number;
}

const GROUND_WIND = { x: 0.8, z: 0.6 } as const;
const GROUND_EMBER = [2.8, 0.75, 0.12] as const;

const INNER_DISC = 0.3;
const LUMA = vec3(0.2126, 0.7152, 0.0722);
const WIND = vec2(GROUND_WIND.x, GROUND_WIND.z);
const DUNE_ACROSS = vec2(0.55, 0.83);
const SNOW = vec3(0.86, 0.92, 1);
const LITTER = vec3(0.62, 0.3, 0.08);
const DRY = vec3(1.18, 1.04, 0.7);
const EMBER = vec3(...GROUND_EMBER);
const RELIEF_STEP = 0.012;
const B = (biome: BiomeType) => float(BiomeTypeToId[biome]);
const G = (ground: TerrainGround) => float(groundNumber(ground));

const layerBiomeTones = (biome: LayerBiome) => {
  const [shadow, body, light] = LAYER_BIOME_LOOKS[biome].tones;
  return { shadow: new Color(shadow), body: new Color(body), light: new Color(light) };
};

const BIOME_TONES = [...BIOMES_BY_ID.map(terrainBiomeTones), ...EVERY_LAYER_BIOME.map(layerBiomeTones)];
const PAINT = uniformArray(
  BIOME_TONES.map((tones) => tones.body),
  "color",
);
const SHADOW_PAINT = uniformArray(
  BIOME_TONES.map((tones) => tones.shadow),
  "color",
);
const LIGHT_PAINT = uniformArray(
  BIOME_TONES.map((tones) => tones.light),
  "color",
);

const TUFT_CONTRAST = 0.6;

const FALLBACK_BIOME_MAP = createFallbackBiomeMap();
const activeBiomeMap = textureLoad(FALLBACK_BIOME_MAP, ivec2(0, 0));
const activeBiomeMapReady = uniform(0, "float");
const activeBiomeMapStack: Texture[] = [];

function createFallbackBiomeMap(): DataTexture {
  const map = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  map.name = "terrain-biome-map-fallback";
  map.magFilter = NearestFilter;
  map.minFilter = NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

function syncActiveBiomeMap(): void {
  activeBiomeMap.value = activeBiomeMapStack.at(-1) ?? FALLBACK_BIOME_MAP;
  activeBiomeMapReady.value = activeBiomeMapStack.length > 0 ? 1 : 0;
}

export function setActiveTerrainBiomeMap(biomeMap: Texture): void {
  const existing = activeBiomeMapStack.indexOf(biomeMap);
  if (existing !== -1) activeBiomeMapStack.splice(existing, 1);
  activeBiomeMapStack.push(biomeMap);
  syncActiveBiomeMap();
}

export function clearActiveTerrainBiomeMap(biomeMap: Texture): void {
  const existing = activeBiomeMapStack.indexOf(biomeMap);
  if (existing === -1) return;
  activeBiomeMapStack.splice(existing, 1);
  syncActiveBiomeMap();
}

interface HexCell {
  col: Node<"float">;
  row: Node<"float">;
}

const oddRow = (row: Node<"float">): Node<"float"> => abs(row).mod(2);

function hexCellOfMiddle(middle: Node<"vec2">): HexCell {
  const row = middle.y.div(TERRAIN_HEX_VERTICAL_SPACING).round();
  const col = middle.x
    .add(oddRow(row).mul(TERRAIN_HEX_HORIZONTAL_SPACING / 2))
    .div(TERRAIN_HEX_HORIZONTAL_SPACING)
    .round();
  return { col, row };
}

function biomeMapCoordOf({ col, row }: HexCell) {
  const wrap = (value: Node<"float">) => value.sub(value.div(BIOME_MAP_SIZE).floor().mul(BIOME_MAP_SIZE));
  return ivec2(int(wrap(col)), int(wrap(row)));
}

const biomeMapCoordAt = (point: Node<"vec2">) =>
  biomeMapCoordOf(hexCellOfMiddle(point.sub(nearestHexLocalPosition(point))));

export function sampleActiveBiomeGroundColor(worldXZ: Node<"vec2">, fallbackColor: Node<"vec3">): Node<"vec3"> {
  const coord = select(activeBiomeMapReady.greaterThan(0.5), biomeMapCoordAt(worldXZ), ivec2(0, 0));
  const raw = activeBiomeMap.load(coord).r.mul(255).round();
  const hasBiome = activeBiomeMapReady.greaterThan(0.5).and(raw.greaterThan(0.5));
  const paint = PAINT.element(int(clamp(raw, float(0), float(BIOME_TONES.length - 1)))) as unknown as Node<"vec3">;
  return select(hasBiome, paint, fallbackColor);
}

export const hexReach = (fromMiddle: Node<"vec2">): Node<"float"> => {
  const local = abs(fromMiddle);
  return max(local.x, dot(local, vec2(0.5, Math.sqrt(3) / 2)));
};

const biomeTexelOf = (biomeMap: Texture, cell: HexCell) => textureLoad(biomeMap, biomeMapCoordOf(cell));

export function groundSurface(input: GroundSurfaceInput) {
  const { at, biomeMap, time, villageMap } = input;
  return Fn(() => {
    const drift = atCorners(groundFractalNoise(at.mul(0.45), 3)).toVar();
    const fromMiddle = nearestHexLocalPosition(at).toVar();
    const dry = smoothstep(TERRAIN_WATER_LEVEL - 0.004, TERRAIN_WATER_LEVEL + 0.012, input.world.y);
    const ground = chooseGround({ biomeMap, at, fromMiddle, dry });
    const biome = ground.get("biome") as Node<"float">;
    const kind = ground.get("kind") as Node<"float">;
    const brush: Brush = {
      at,
      time,
      drift,
      seen: smoothstep(0.16, 0.07, fwidth(at.x).add(fwidth(at.y))).toVar(),
      tones: biomeTones(int(biome), input.meshTint),
      albedo: vec3(0).toVar(),
      slope: vec2(0).toVar(),
      gloss: float(0).toVar(),
      glow: vec3(0).toVar(),
    };
    const { albedo, slope, gloss, glow } = brush;

    If(kind.equal(G("water")), () => {
      albedo.assign(input.meshColour);
    })
      .ElseIf(biome.equal(B(BiomeType.Beach)).or(biome.equal(B(BiomeType.SubtropicalDesert))), () =>
        paintDunes(brush, biome.equal(B(BiomeType.Beach)).select(0.3, 1)),
      )
      .ElseIf(
        kind
          .equal(G("sand"))
          .or(kind.equal(G("rock")))
          .or(kind.equal(G("ash"))),
        () => paintPlates(brush, kind.equal(G("ash")).select(1, 0)),
      )
      .ElseIf(kind.equal(G("snow")), () => paintSnow(brush))
      .Else(() => paintTufts(brush, biome, kind, input.tuftRelief));

    const contest = (ground.get("contest") as Node<"float">).mul(0.5);
    albedo.assign(mix(albedo, ground.get("other") as Node<"vec3">, contest));
    glow.mulAssign(contest.oneMinus());
    const highland = smoothstep(0.25, 0.8, input.climate.z);
    albedo.assign(mix(vec3(dot(albedo, LUMA)), albedo, mix(1.1, 0.95, highland)));

    const wet = smoothstep(TERRAIN_WATER_LEVEL + 0.05, TERRAIN_WATER_LEVEL, input.world.y);
    albedo.mulAssign(mix(1, 0.74, wet));
    const paved = float(0).toVar();
    if (villageMap) {
      If(villageMap.paving.greaterThanEqual(0), () => {
        const cell = biomeMapCoordOf(hexCellOfMiddle(at.sub(fromMiddle)));
        const texel = textureLoad(villageMap.texture, cell).toVar();
        paved.assign(villageFlag(texel, VILLAGE_PAVED));
        const pixel = { across: dFdx(at).toVar(), down: dFdy(at).toVar() };
        const road = toGateRoad(villageMap, at);
        If(villageFlag(texel, VILLAGE_CELL).greaterThan(0.5).or(road.distance.lessThan(GATE_ROAD_REACH)), () => {
          albedo.assign(villageGround(villageMap, { at, local: fromMiddle, texel, paved, pixel, road }, albedo));
        });
      });
    }
    return GroundSurface(albedo, slope.mul(input.top), gloss, glow.mul(input.top), paved, fromMiddle);
  })();
}

const HEX_INRADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / 2;
const LANE_FAR = 99;
const GATE_ROAD_REACH = VILLAGE_GATE_ROAD.halfWidth * 2;
const tone = (hex: string) => {
  const colour = new Color(hex);
  return vec3(colour.r, colour.g, colour.b);
};
const VILLAGE = {
  earth: [tone("#a98157"), tone("#d0ab7a")],
  gravel: [tone("#948e84"), tone("#cdc6b8")],
  cobble: [tone("#6f6c69"), tone("#a9a49c")],
  flagstone: [tone("#b9a27e"), tone("#e2d2b0")],
  joint: tone("#3f3a35"),
} as const;

function stones(at: Node<"vec2">, scale: number, dark: Node<"vec3">, light: Node<"vec3">): Node<"vec3"> {
  const cell = mx_worley_noise_vec2(at.mul(scale), 1).toVar();
  const face = mix(dark, light, groundNoise(at.mul(scale).floor().add(0.5)).mul(0.5).add(0.5));
  return mix(VILLAGE.joint, face, smoothstep(0, 0.09, cell.y.sub(cell.x)));
}

function paving(at: Node<"vec2">, tier: Node<"float">): Node<"vec3"> {
  return Fn(() => {
    const surface = vec3(0).toVar();
    If(tier.lessThan(0.5), () => {
      surface.assign(mix(VILLAGE.earth[0], VILLAGE.earth[1], groundNoise(at.mul(6)).mul(0.5).add(0.5)));
    })
      .ElseIf(tier.lessThan(1.5), () => {
        surface.assign(mix(VILLAGE.gravel[0], VILLAGE.gravel[1], step(0.1, groundNoise(at.mul(48)))));
      })
      .ElseIf(tier.lessThan(2.5), () => {
        surface.assign(stones(at, 14, VILLAGE.cobble[0], VILLAGE.cobble[1]));
      })
      .Else(() => {
        surface.assign(stones(at, 7, VILLAGE.flagstone[0], VILLAGE.flagstone[1]));
      });
    return surface;
  })();
}

interface VillagePoint {
  at: Node<"vec2">;
  local: Node<"vec2">;
  texel: Node<"vec4">;
  paved: Node<"float">;
  pixel: Pixel;
  road: Way;
}

interface Pixel {
  across: Node<"vec2">;
  down: Node<"vec2">;
}

interface Way {
  distance: Node<"float">;
  away: Node<"vec2">;
}

function villageGround(
  village: TerrainVillageMap,
  { at, local, texel, paved, pixel, road }: VillagePoint,
  albedo: Node<"vec3">,
): Node<"vec3"> {
  const flagged = (bit: number) => villageFlag(texel, bit).greaterThan(0.5);
  const lanes = texel.g.mul(255).round();
  const turn = atan(local.y, local.x)
    .sub(Math.PI / 6)
    .add(Math.PI * 2)
    .mod(Math.PI * 2);
  const edge = floor(turn.div(Math.PI / 3));
  const facing = edge.add(1).mul(Math.PI / 3);
  const toEdge = vec2(cos(facing), sin(facing)).toVar();
  const fromEdge = float(HEX_INRADIUS).sub(dot(local, toEdge));
  const edgeHasLane = floor(lanes.div(exp2(edge)))
    .mod(2)
    .greaterThan(0.5)
    .and(flagged(VILLAGE_CELL));
  const sway = groundNoise(at.mul(3.1)).mul(VILLAGE_PATH.swing);
  const tier = village.paving;
  const surface = paving(at, tier).toVar();
  const lane = roadSurface(
    surface,
    tier,
    { distance: select(edgeHasLane, fromEdge, float(LANE_FAR)), away: toEdge },
    sway.add(VILLAGE_PATH.halfWidth),
    pixel,
  );
  const gateRoad = roadSurface(surface, tier, road, sway.add(VILLAGE_GATE_ROAD.halfWidth), pixel);
  const withFloor = mix(albedo, surface, paved);
  return mix(mix(withFloor, lane.colour, lane.cover), gateRoad.colour, gateRoad.cover);
}

function roadSurface(
  surface: Node<"vec3">,
  tier: Node<"float">,
  { distance, away }: Way,
  width: Node<"float">,
  { across, down }: Pixel,
): { colour: Node<"vec3">; cover: Node<"float"> } {
  const soft = dot(away, across).abs().add(dot(away, down).abs()).max(0.002).toVar();
  const cover = softBelow(distance, width, soft).toVar();
  const kerb = cover.sub(softBelow(distance, width.sub(VILLAGE_PATH.kerb), soft));
  const rutted = step(tier, float(1.5));
  const ruts = softBelow(distance.sub(width.mul(0.48)).abs(), float(0.012), soft).mul(rutted);
  const shade = kerb.mul(0.32).add(ruts.mul(0.22));
  return { colour: surface.mul(float(1).sub(shade)), cover };
}

function villageFlag(texel: Node<"vec4">, bit: number): Node<"float"> {
  return floor(texel.r.mul(255).round().div(bit)).mod(2);
}

function softBelow(distance: Node<"float">, edge: Node<"float">, soft: Node<"float">): Node<"float"> {
  return smoothstep(edge.add(soft), edge.sub(soft), distance);
}

function toGateRoad({ gate, centre }: TerrainVillageMap, at: Node<"vec2">): Way {
  const along = gate.sub(centre).normalize();
  const reached = dot(at.sub(gate), along).clamp(0, VILLAGE_GATE_ROAD.length);
  const apart = at.sub(gate.add(along.mul(reached))).toVar();
  const distance = apart.length().toVar();
  return { distance, away: apart.div(distance.max(1e-4)) };
}

interface Tones {
  shadow: Node<"vec3">;
  body: Node<"vec3">;
  light: Node<"vec3">;
}

interface Brush {
  at: Node<"vec2">;
  time: Node<"float">;
  drift: Node<"float">;
  seen: Node<"float">;
  tones: Tones;
  albedo: Node<"vec3">;
  slope: Node<"vec2">;
  gloss: Node<"float">;
  glow: Node<"vec3">;
}

function biomeTones(biome: Node<"int">, tint: Node<"vec3">): Tones {
  return {
    shadow: (SHADOW_PAINT.element(biome) as unknown as Node<"vec3">).mul(tint).toVar(),
    body: (PAINT.element(biome) as unknown as Node<"vec3">).mul(tint).toVar(),
    light: (LIGHT_PAINT.element(biome) as unknown as Node<"vec3">).mul(tint).toVar(),
  };
}

const ramp = (tones: Tones, height: Node<"float">): Node<"vec3"> =>
  mix(mix(tones.shadow, tones.body, smoothstep(0, 0.5, height)), tones.light, smoothstep(0.5, 1, height));

function relief(at: Node<"vec2">, heightAt: (point: Node<"vec2">) => Node<"float">): Relief {
  const height = heightAt(at).toVar();
  const east = heightAt(at.add(vec2(RELIEF_STEP, 0)));
  const north = heightAt(at.add(vec2(0, RELIEF_STEP)));
  return { height, slope: vec2(east.sub(height), north.sub(height)).div(RELIEF_STEP) };
}

const dunes = (point: Node<"vec2">): Node<"float"> => {
  const sway = groundNoise(point.mul(0.7)).mul(2.2);
  const wave = dot(point, DUNE_ACROSS).mul(3.2).add(sway).sin().mul(0.5).add(0.5);
  const ripple = dot(point, WIND).mul(34).add(sway.mul(5)).sin().mul(0.5).add(0.5);
  return smoothstep(0, 1, wave).mul(0.86).add(ripple.mul(0.14));
};

export const plates = (point: Node<"vec2">): Node<"float"> => {
  const cell = mx_worley_noise_vec2(point.mul(2.2).add(groundNoise(point.mul(1.3)).mul(0.25)), 1).toVar();
  const rough = groundNoise(point.mul(11)).mul(0.1);
  return smoothstep(0, 0.14, cell.y.sub(cell.x)).mul(0.75).add(cell.x.oneMinus().mul(0.25)).add(rough).clamp(0, 1);
};

const drifts = (point: Node<"vec2">): Node<"float"> =>
  groundFractalNoise(point.mul(0.9).add(dot(point, WIND).mul(0.6).sin().mul(0.2)), 3)
    .mul(0.5)
    .add(0.5);

function paintTufts(brush: Brush, biome: Node<"float">, kind: Node<"float">, tuftRelief: number): void {
  const { at, drift, seen, tones, albedo } = brush;
  const shape = tufts(at);
  const height = mix(0.6, shape.height, seen.mul(TUFT_CONTRAST)).mul(0.5).add(drift.mul(0.2)).add(0.22);
  albedo.assign(ramp(tones, height));
  const parched = biome.equal(B(BiomeType.Shrubland)).select(0.4, kind.equal(G("grass")).select(0.2, 0));
  albedo.mulAssign(mix(vec3(1), DRY, smoothstep(0.05, 0.45, drift).mul(parched)));
  const leafy = biome
    .equal(B(BiomeType.TemperateDeciduousForest))
    .or(biome.equal(B(BiomeType.TropicalSeasonalForest)))
    .select(0.45, 0);
  If(leafy.greaterThan(0), () => {
    const fallen = smoothstep(0.3, 0.42, groundNoise(at.mul(7).add(9.3))).mul(seen);
    albedo.assign(mix(albedo, LITTER.mul(shape.height.mul(0.6).add(0.7)), fallen.mul(leafy)));
  });
  const snowy = kind.equal(G("tundra")).select(0.85, biome.equal(B(BiomeType.Taiga)).select(0.6, 0));
  const lies = float(0).toVar();
  If(snowy.greaterThan(0), () => {
    const patches = groundFractalNoise(at.mul(0.8).add(5.5), 3).add(shape.height.mul(0.25));
    lies.assign(smoothstep(0.12, 0.4, patches).mul(snowy));
    albedo.assign(mix(albedo, SNOW.mul(shape.height.mul(0.12).add(0.9)), lies));
  });
  brush.slope.assign(
    shape.slope
      .mul(tuftRelief * TUFT_CONTRAST)
      .mul(seen)
      .mul(lies.mul(0.7).oneMinus()),
  );
}

function paintDunes(brush: Brush, strength: Node<"float">): void {
  const { at, drift, seen, tones } = brush;
  const shape = relief(at, dunes);
  const height = mix(0.6, shape.height, strength.mul(seen.mul(0.5).add(0.5)));
  brush.albedo.assign(ramp(tones, height.mul(0.8).add(drift.mul(0.12)).add(0.1)));
  brush.slope.assign(shape.slope.mul(0.07).mul(strength));
}

function paintPlates(brush: Brush, molten: Node<"float">): void {
  const { at, time, drift, seen, tones, albedo } = brush;
  const shape = relief(at, plates);
  const split = smoothstep(0.32, 0.08, shape.height).mul(seen);
  albedo.assign(ramp(tones, mix(0.55, shape.height, seen).mul(0.75).add(drift.mul(0.15)).add(0.12)));
  albedo.mulAssign(mix(1, 0.4, split));
  brush.slope.assign(shape.slope.mul(0.035).mul(seen));
  const breathe = time.mul(0.9).add(drift.mul(9)).sin().mul(0.3).add(0.7);
  brush.glow.assign(
    EMBER.mul(split)
      .mul(smoothstep(-0.1, 0.3, drift))
      .mul(breathe)
      .mul(molten),
  );
}

function paintSnow(brush: Brush): void {
  const shape = relief(brush.at, drifts);
  brush.albedo.assign(ramp(brush.tones, shape.height.mul(0.7).add(0.25)));
  brush.slope.assign(shape.slope.mul(0.16));
  brush.gloss.assign(0.25);
}

const Ground = struct({ biome: "float", kind: "float", other: "vec3", contest: "float" });

const BORDER = { sway: 0.22, blend: 0.1 };
const WOBBLE = { octaves: 4, strength: 0.45 };
const WOBBLE_AT_MOST = WOBBLE.strength * (2 - 2 ** (1 - WOBBLE.octaves));
const REACHED_BY_NO_NEIGHBOUR = HEX_INRADIUS - BORDER.blend - BORDER.sway * WOBBLE_AT_MOST;

const STEPS_FROM_EVEN_ROW = getNeighborHexes(0, 0);
const STEPS_FROM_ODD_ROW = getNeighborHexes(0, 1);

const cellBeside = ({ col, row }: HexCell, side: number): HexCell => {
  const [fromEven, fromOdd] = [STEPS_FROM_EVEN_ROW[side]!, STEPS_FROM_ODD_ROW[side]!];
  return { col: col.add(mix(fromEven.col, fromOdd.col, oddRow(row))), row: row.add(fromEven.row) };
};

function chooseGround(input: { biomeMap: Texture; at: Node<"vec2">; fromMiddle: Node<"vec2">; dry: Node<"float"> }) {
  const { at, fromMiddle, dry } = input;
  return Fn(() => {
    const middle = hexCellOfMiddle(at.sub(fromMiddle));
    const cell = { col: middle.col.toVar(), row: middle.row.toVar() };
    const own = biomeTexelOf(input.biomeMap, cell).toVar();
    const ownBiome = own.r.mul(255).round();
    const ownKind = own.g.mul(255).round();
    const ownWater = ownKind.equal(G("water"));
    const ownPaint = PAINT.element(int(ownBiome)) as unknown as Node<"vec3">;
    const biome = ownBiome.toVar();
    const kind = ownKind.toVar();
    const claim = float(0.5).toVar();
    const other = ownPaint.toVar();
    const contest = float(0).toVar();
    const reachFrom = ownWater.select(0, REACHED_BY_NO_NEIGHBOUR).toVar();
    const wobble = float(0).toVar();
    If(own.b.greaterThan(0.5), () => {
      If(ownWater.not().and(hexReach(fromMiddle).greaterThan(REACHED_BY_NO_NEIGHBOUR)), () => {
        wobble.assign(groundFractalNoise(at.mul(1.6).add(4.1), WOBBLE.octaves).mul(WOBBLE.strength));
      });
      const outside = smoothstep(INNER_DISC, INNER_DISC + 0.3, fromMiddle.length().div(HEX_INRADIUS));
      STEPS_FROM_EVEN_ROW.forEach((_, side) => {
        const toward = vec2(Math.cos((side * Math.PI) / 3), Math.sin((side * Math.PI) / 3));
        const reach = dot(fromMiddle, toward).toVar();
        If(reach.greaterThan(reachFrom), () => {
          const beside = biomeTexelOf(input.biomeMap, cellBeside(cell, side)).toVar();
          const besideBiome = beside.r.mul(255).round();
          const besideKind = beside.g.mul(255).round();
          const meets = besideBiome
            .greaterThan(0)
            .and(besideKind.notEqual(G("water")))
            .and(besideBiome.notEqual(ownBiome));
          const leaning = besideBiome.greaterThan(ownBiome).select(wobble, wobble.negate());
          const ours = float(HEX_INRADIUS).sub(reach).sub(leaning.mul(BORDER.sway));
          const shore = outside.mul(smoothstep(0, 0.4, reach.div(HEX_INRADIUS))).mul(dry);
          const theirs = meets.select(ownWater.select(shore, step(ours, 0)), 0).toVar();
          const besidePaint = PAINT.element(int(besideBiome)) as unknown as Node<"vec3">;
          If(theirs.greaterThan(claim), () => {
            claim.assign(theirs);
            biome.assign(besideBiome);
            kind.assign(besideKind);
          });
          const close = meets
            .and(ownWater.not())
            .select(smoothstep(BORDER.blend, 0, abs(ours)), 0)
            .toVar();
          If(close.greaterThan(contest), () => {
            contest.assign(close);
            other.assign(mix(besidePaint, ownPaint, step(0.5, theirs)));
          });
        });
      });
    });
    return Ground(biome, kind, other, contest);
  })();
}
