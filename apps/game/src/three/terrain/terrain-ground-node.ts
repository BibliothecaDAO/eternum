import { MAP_RINGS } from "./map-rings";
import { positionWorld } from "three/tsl";
import { terrainDetailTile, terrainWaveTile } from "./terrain-detail-tile";
import { BiomeType, BiomeTypeToId, getNeighborHexes } from "@bibliothecadao/types/terrain";
import { Color, DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, Vector3, Vector4, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import {
  Fn,
  If,
  abs,
  dFdx,
  dFdy,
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
  texture,
  textureLoad,
  uniform,
  uniformArray,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

import { atCorners, handedFromCorners, nodesOf, shadesAtCorners } from "../corner-shading";
import { groundFractalNoise, groundNoise } from "./ground-noise";
import { tufts, type Relief } from "./ground-tufts";
import { EVERY_LAYER_BIOME, LAYER_BIOME_LOOKS, type LayerBiome } from "./layer-biomes";
import { layerBiomePaint, BIOMES_BY_ID, BIOME_MAP_SIZE, groundNumber } from "./terrain-biome-map";
import {
  BORDER,
  BORDER_SWAYS_AT_MOST,
  NEVER_SOAKED,
  SHORE_ANSWERS,
  WOBBLE,
  WOBBLE_LIMIT,
  SHORE_DRIFT,
} from "./terrain-shore";
import {
  farthestWave,
  foamOf,
  BORE_SEEN_FROM,
  type Pixel,
  SEA_SHELF,
  type Shore,
  bedBumps,
  swellSlope,
  unevenBed,
  wash,
  type WaterAir,
  waterOver,
  waveLateness,
  WAVES_REACH_AT_MOST,
} from "./terrain-water-node";
import { TERRAIN_HEX_HORIZONTAL_SPACING, TERRAIN_HEX_VERTICAL_SPACING } from "./terrain-coordinates";
import { nearestHexLocalPosition } from "./terrain-hex-node";
import { POND_DEPTH, type TerrainVillageMap } from "./terrain-village-map";
import { terrainBiomeTones, type TerrainGround } from "./terrain-palette";

const GroundSurface = struct({
  albedo: "vec3",
  slope: "vec2",
  roughness: "float",
  glow: "vec3",
  paved: "float",
  fromMiddle: "vec2",
});

export interface GroundSurfaceInput {
  layer: boolean;
  realm: boolean;
  biomeAt: Node<"vec2">;
  biomeMap: Texture;
  villageMap: TerrainVillageMap | null;
  at: Node<"vec2">;
  meshTint: Node<"vec3">;
  top: Node<"float">;
  landform: Node<"float">;
  roughness: Node<"float">;
  time: Node<"float">;
  tuftRelief: number;
  sea: { time: Node<"float">; air: WaterAir | null } | null;
}

const GROUND_WIND = { x: 0.8, z: 0.6 } as const;
const GROUND_EMBER = [2.8, 0.75, 0.12] as const;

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
const ANSWERS = [...BIOMES_BY_ID.map((biome) => SHORE_ANSWERS[biome]), ...EVERY_LAYER_BIOME.map(() => NEVER_SOAKED)];
const SHORE_ANSWER = uniformArray(
  ANSWERS.map(({ reach, foam, shine, driesIn }) => new Vector4(reach, foam, shine, driesIn)),
  "vec4",
);
const SOAKED = uniformArray(
  ANSWERS.map(({ soaked }) => new Vector3(...soaked)),
  "vec3",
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

const cellAtPoint = (point: Node<"vec2">) => hexCellOfMiddle(point.sub(nearestHexLocalPosition(point)));

export function sampleActiveBiomeGroundColor(worldXZ: Node<"vec2">, fallbackColor: Node<"vec3">): Node<"vec3"> {
  const coord = select(activeBiomeMapReady.greaterThan(0.5), biomeMapCoordOf(cellAtPoint(worldXZ)), ivec2(0, 0));
  const raw = activeBiomeMap.load(coord).r.mul(255).round();
  const hasBiome = activeBiomeMapReady.greaterThan(0.5).and(raw.greaterThan(0.5));
  const paint = PAINT.element(int(clamp(raw, float(0), float(BIOME_TONES.length - 1)))) as unknown as Node<"vec3">;
  return select(hasBiome, paint, fallbackColor);
}

export const hexReach = (fromMiddle: Node<"vec2">): Node<"float"> => {
  const local = abs(fromMiddle);
  return max(local.x, dot(local, vec2(0.5, Math.sqrt(3) / 2)));
};

function groundInCell(map: Texture, cell: HexCell) {
  const raw = textureLoad(map, biomeMapCoordOf(cell)).toVar();
  return { biome: raw.r.mul(255).round(), kind: raw.g.mul(255).round(), border: raw.b };
}

export function groundAtPoint(map: Texture, point: Node<"vec2">) {
  return groundInCell(map, cellAtPoint(point));
}

function broadStrokes({ biomeMap, biomeAt, at, sea }: GroundSurfaceInput) {
  const drift = groundFractalNoise(at.mul(0.45), 3);
  if (!sea) return { drift: atCorners(drift), shore: null };
  const land = landAround(biomeMap, biomeAt);
  const smooth = {
    drift: { kind: "float", node: drift },
    lateness: { kind: "float", node: waveLateness(at) },
    bumps: { kind: "float", node: bedBumps(at) },
    swell: { kind: "vec2", node: swellSlope(at, sea.time) },
  } as const;
  const shore = shadesAtCorners()
    ? handedFromCorners({ ...land, ...smooth })
    : { ...handedFromCorners(land), ...nodesOf(smooth) };
  return { drift: shore.drift, shore };
}

type ShoreStrokes = NonNullable<ReturnType<typeof broadStrokes>["shore"]>;

export function groundSurface(input: GroundSurfaceInput) {
  const { at, biomeMap, time, villageMap } = input;
  const strokes = broadStrokes(input);
  const canopy =
    input.realm || !input.sea
      ? null
      : handedFromCorners({
          sun: { kind: "float", node: groundNoise(at.mul(vec2(0.23, 0.38)).sub(WIND.mul(time.mul(0.19)))) },
        }).sun;
  const { shore } = strokes;
  return Fn(() => {
    const drift = strokes.drift.toVar();
    const pixel = { across: dFdx(at).toVar(), down: dFdy(at).toVar() };
    const fromMiddle = nearestHexLocalPosition(input.biomeAt).toVar();
    const inland = shore ? shore.inland.add(drift.clamp(-1, 1).mul(SHORE_DRIFT * SEA_SHELF)).toVar() : float(SEA_SHELF);
    const ground = chooseGround({ biomeMap, at: input.biomeAt, fromMiddle, drift, inland });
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

    if (input.layer) paintDepth(brush, biome);
    else
      If(inland.lessThan(0).or(kind.equal(G("water"))), () => {
        if (shore) albedo.assign(shore.bed);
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
        .Else(() => paintTufts(brush, biome, kind, input.tuftRelief, input.realm));

    const contest = (ground.get("contest") as Node<"float">).mul(0.5);
    albedo.assign(mix(albedo, ground.get("other") as Node<"vec3">, contest));
    glow.mulAssign(contest.oneMinus());
    if (canopy) {
      const sun = smoothstep(-0.45, 0.55, canopy.add(drift.mul(0.48)));
      albedo.mulAssign(mix(vec3(0.87, 0.93, 1), vec3(1.17, 1.1, 0.98), sun));
    }
    const highland = smoothstep(0.25, 0.8, input.landform);
    albedo.assign(mix(vec3(dot(albedo, LUMA)), albedo, !canopy ? mix(1.1, 0.95, highland) : mix(0.91, 0.8, highland)));

    const paved = float(0).toVar();
    const pond = input.realm ? float(0).toVar() : null;
    if (villageMap) {
      const green = kind.equal(G("grass")).or(kind.equal(G("forest")));
      const meadow = vec3(0.67, 0.96, 1.3);
      if (input.sea && !input.realm) albedo.mulAssign(green.select(meadow, vec3(1)));
      If(villageMap.paving.greaterThanEqual(0), () => {
        paved.assign(1);
        const local = at.sub(villageMap.centre).toVar();
        const uv = local.div(villageMap.span).add(0.5);
        const sunlight = smoothstep(0, 9, local.add(vec2(3, 3)).length())
          .oneMinus()
          .toVar();
        albedo.mulAssign(green.select(mix(meadow, vec3(1, 1.24, 1.65), sunlight), vec3(1)));
        const courtyard = smoothstep(0.6, 3.8, local.length()).oneMinus();
        glow.addAssign(vec3(0.1, 0.054, 0.012).mul(courtyard));
        const ground = texture(villageMap.texture, uv).level(float(0)).toVar();
        if (pond) pond.assign(ground.a);
        If(max(ground.r, max(ground.g, ground.b)).greaterThan(0), () => {
          albedo.assign(villageGround(villageMap, at, ground, albedo));
        });
      });
    }
    const roughness = mix(input.roughness, 0.35, gloss).toVar();
    if (input.sea && shore) washOver({ ...input.sea, pond, at, pixel, shore, inland, albedo, slope, glow, roughness });
    return GroundSurface(albedo, slope.mul(input.top), roughness, glow.mul(input.top), paved, fromMiddle);
  })();
}

interface WashedGround {
  pond: Node<"float"> | null;
  time: Node<"float">;
  air: WaterAir | null;
  at: Node<"vec2">;
  pixel: Pixel;
  shore: ShoreStrokes;
  inland: Node<"float">;
  albedo: Node<"vec3">;
  slope: Node<"vec2">;
  glow: Node<"vec3">;
  roughness: Node<"float">;
}

function washOver({
  pond,
  time,
  air,
  at,
  pixel,
  shore: strokes,
  inland,
  albedo,
  slope,
  glow,
  roughness,
}: WashedGround): void {
  const fresh = pond ? step(0.35, pond).toVar() : undefined;
  if (pond && fresh) {
    inland = mix(inland, pond.mul(-2 * POND_DEPTH).add(POND_DEPTH), fresh).toVar();
    time = time.mul(mix(1, 0.65, fresh)).toVar();
  }
  const depth = inland.negate().toVar();
  const foam = float(0).toVar();
  const { answer } = strokes;
  const shore: Shore = {
    pond: fresh,
    inland,
    reach: fresh ? mix(answer.x, 0.008, fresh) : answer.x,
    foam: fresh ? mix(answer.y, 0.85, fresh) : answer.y,
    driesIn: answer.w,
  };
  If(inland.greaterThan(-BORE_SEEN_FROM).and(inland.lessThan(farthestWave(shore.reach))), () => {
    const run = wash(at, shore, time, strokes.lateness);
    depth.assign(run.depth);
    If(run.submerged, () => {
      albedo.mulAssign(strokes.soaked);
    }).Else(() => {
      foam.assign(foamOf({ at, time, shore, run, pixel }));
      const damp = smoothstep(shore.reach.mul(0.6), 0, inland).mul(0.6);
      const soaked = run.wet.mul(run.wet.oneMinus().mul(0.5).add(1)).max(damp).clamp(0, 1).toVar();
      const shines = smoothstep(0.35, 1, run.wet).mul(answer.z).toVar();
      albedo.mulAssign(mix(vec3(1), strokes.soaked, soaked));
      glow.mulAssign(soaked.oneMinus());
      slope.mulAssign(shines.mul(0.7).oneMinus());
      roughness.assign(mix(roughness, 0.16, shines));
    });
  });
  If(depth.greaterThan(0), () => {
    const water = waterOver({
      pond: fresh,
      at,
      time,
      under: albedo,
      depth,
      bed: unevenBed(strokes.bumps, fresh ? depth.mul(mix(1, 1.35, fresh)) : depth),
      foam,
      air,
      pixel,
      swell: fresh ? strokes.swell.mul(mix(1, 0.3, fresh)) : strokes.swell,
    });
    const cover = water.cover.toVar();
    albedo.assign(mix(albedo, water.albedo, cover));
    glow.assign(mix(glow, water.glow, cover));
    slope.assign(mix(slope, water.slope, cover));
    roughness.assign(mix(roughness, water.roughness, cover));
  });
}

const HEX_INRADIUS = TERRAIN_HEX_HORIZONTAL_SPACING / 2;
const tone = (hex: string) => {
  const colour = new Color(hex);
  return vec3(colour.r, colour.g, colour.b);
};
function courses(at: Node<"vec2">, scale: number, light: Node<"vec3">, dark: Node<"vec3">) {
  const block = at.mul(vec2(scale, scale * 1.6));
  const rows = vec2(block.x.add(block.y.floor().mod(2).mul(0.5)), block.y).toVar();
  const tint = groundNoise(rows.floor().add(0.5)).mul(0.5).add(0.5);
  const local = rows.fract().sub(0.5).abs();
  const edge = max(local.x, local.y).add(local.x.mul(local.y).mul(0.2));
  const stone = mix(dark, light, tint);
  return stone.mul(smoothstep(0.38, 0.54, edge).mul(-0.3).add(1));
}

function villageGround(
  village: TerrainVillageMap,
  at: Node<"vec2">,
  mask: Node<"vec4">,
  grass: Node<"vec3">,
): Node<"vec3"> {
  const broad = groundNoise(at.mul(3)).toVar();
  const grain = groundNoise(at.mul(12)).toVar();
  const wear = broad.mul(0.3).add(grain.mul(0.12));
  const distance = at.sub(village.centre).length();
  const front = village.paving.mul(2).sub(0.5).sub(distance.mul(0.1)).add(broad.mul(0.08));
  const stone = smoothstep(-0.2, 0.2, front);
  const soil = mix(tone("#ae794d"), tone("#e6bc81"), wear.add(0.5));
  const brick = courses(at, 6, tone("#ce996a"), tone("#976753"));
  const blocks = courses(at, 4, tone("#ffdfae"), tone("#b79c7e"));
  const field = mix(tone("#ba8d31"), tone("#e1b54c"), wear.add(0.5));
  const worn = mix(soil, field, smoothstep(0.75, 1, mask.b));
  const planted = mix(grass, worn, smoothstep(0.28, 0.62, mask.b.add(wear)));
  const court = smoothstep(0.22, 0.65, mask.r.add(wear));
  const yards = mix(planted, mix(soil, brick, stone), court);
  const track = mask.g.add(wear.mul(0.55));
  const kerb = smoothstep(0.46, 0.55, track)
    .sub(smoothstep(0.55, 0.64, track))
    .mul(stone)
    .mul(court.oneMinus());
  const road = mix(soil.mul(1.3), blocks.mul(1.35), stone).mul(kerb.mul(0.42).oneMinus());
  return mix(yards, road, smoothstep(0.34, 0.62, track));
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
  return wave;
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

function paintTufts(brush: Brush, biome: Node<"float">, kind: Node<"float">, tuftRelief: number, realm: boolean): void {
  const { at, drift, seen, tones, albedo } = brush;
  const cold = biome.equal(B(BiomeType.Taiga));
  const jungle = biome.equal(B(BiomeType.TemperateRainForest));
  const setting = (north: number, tropics: number, other = 1) =>
    realm ? cold.select(north, jungle.select(tropics, other)) : float(other);
  const grassland = biome.equal(B(BiomeType.Grassland));
  const shape = tufts(at.mul(realm ? setting(2.1, 1.25) : grassland.select(1.7, 1)));
  const height = mix(
    0.6,
    shape.height,
    seen.mul(TUFT_CONTRAST).mul(realm ? setting(0.34, 0.18) : grassland.select(1.45, 0.72)),
  )
    .mul(0.5)
    .add(drift.mul(0.2))
    .add(0.22);
  albedo.assign(ramp(tones, height));
  if (realm)
    If(jungle, () => {
      const soil = groundFractalNoise(at.mul(1.05), 2).add(drift.mul(0.6));
      const moss = smoothstep(-0.55, 0.47, soil.add(shape.height.mul(0.14)));
      const loam = mix(tone("#24170f"), tone("#533522"), shape.height.mul(0.38).add(0.28));
      albedo.assign(mix(loam, ramp(tones, moss.mul(0.65).add(0.22)), smoothstep(-0.98, -0.05, soil)));
    });
  const parched = biome.equal(B(BiomeType.Shrubland)).select(0.4, kind.equal(G("grass")).select(0.2, 0));
  albedo.mulAssign(mix(vec3(1), DRY, smoothstep(0.05, 0.45, drift).mul(parched)));
  const leafy = biome
    .equal(B(BiomeType.TemperateDeciduousForest))
    .or(biome.equal(B(BiomeType.TropicalSeasonalForest)))
    .select(0.45, realm ? jungle.select(0.12, 0) : 0);
  If(leafy.greaterThan(0), () => {
    const fallen = smoothstep(0.3, 0.42, groundNoise(at.mul(setting(7, 11, 7)).add(9.3))).mul(seen);
    albedo.assign(mix(albedo, LITTER.mul(shape.height.mul(0.6).add(0.7)), fallen.mul(leafy)));
  });
  const snowy = kind.equal(G("tundra")).select(0.85, cold.select(realm ? 0.84 : 0.38, 0));
  const lies = float(0).toVar();
  If(snowy.greaterThan(0), () => {
    const patches = groundFractalNoise(at.mul(cold.select(0.46, 0.8)).add(5.5), 3).add(
      shape.height.mul(cold.select(0.035, 0.15)),
    );
    lies.assign(smoothstep(cold.select(-0.12, 0.12), cold.select(0.31, 0.4), patches).mul(snowy));
    albedo.assign(mix(albedo, SNOW.mul(shape.height.mul(0.12).add(0.9)), lies));
  });
  brush.slope.assign(
    shape.slope
      .mul(tuftRelief * TUFT_CONTRAST)
      .mul(realm ? setting(1.5, 0.64) : grassland.select(2.2, 1))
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

function paintDepth({ at, tones, albedo, drift, slope, gloss, glow, time }: Brush, biome: Node<"float">) {
  const is = (name: LayerBiome) => biome.equal(layerBiomePaint(name));
  const flow = texture(terrainWaveTile(), at.mul(0.061)).level(float(0));
  const cloud = texture(terrainWaveTile(), at.mul(0.085).add(time.mul(vec2(0.003, 0.006)))).level(float(0));
  const wind = cloud.b;
  const fold = flow.b.mul(0.75).add(drift.mul(0.16)).add(0.09);
  const face = flow.rg.sub(0.5);
  const tilt = vec2(at.x.add(at.y.mul(0.56)), at.y.sub(at.x.mul(0.56)));
  const rush = texture(terrainWaveTile(), tilt.mul(vec2(0.15, 0.31)).add(face.mul(0.028))).level(float(0));
  const banks = fold.mul(0.82).add(rush.b.mul(0.22));
  const wet = smoothstep(0.36, 0.54, banks).oneMinus();
  const rim = smoothstep(0.34, 0.47, banks).mul(smoothstep(0.5, 0.58, banks).oneMinus());
  const crowns = smoothstep(0.5, 0.72, banks);
  const moss = ramp(tones, rush.b.mul(0.35).add(crowns.mul(0.39)).add(0.19));
  const rain = texture(
    terrainWaveTile(),
    at
      .mul(0.18)
      .add(face.mul(0.021))
      .sub(time.mul(vec2(0.002, 0.005))),
  ).level(float(0));
  const inward = smoothstep(1, 26, positionWorld.xz.sub(MAP_RINGS.centre).length()).oneMinus();
  const light = smoothstep(0.32, 0.71, wind).mul(inward.mul(0.55).add(0.45));
  const lace = rain.a.mul(wet).mul(light);
  const gleam = vec3(0.79, 0.44, 0.21);
  const bank = mix(moss, vec3(0.33, 0.16, 0.062), wet.mul(0.83));
  const plates = texture(terrainDetailTile(), tilt.mul(vec2(0.048, 0.118)).add(face.mul(0.011))).level(float(0));
  const seam = smoothstep(0.08, 0.58, plates.r).oneMinus();
  const ridge = plates.ba.sub(0.5);
  albedo.assign(moss);
  slope.assign(face.mul(0.32).add(rush.rg.sub(0.5).mul(0.23)));
  gloss.assign(0.16);
  If(is("amber-seep"), () => {
    albedo.assign(mix(bank, gleam, rim.mul(0.23)));
    slope.assign(mix(slope, rain.rg.sub(0.5).mul(0.31), wet));
    gloss.assign(wet.mul(0.5).add(0.17));
    glow.assign(gleam.mul(rim.mul(0.11).add(lace.mul(0.25))).add(vec3(0.069, 0.028, 0.006).mul(wet)));
  })
    .ElseIf(is("rootweave"), () => {
      albedo.assign(ramp(tones, plates.g.mul(0.55).add(flow.b.mul(0.46))).mul(seam.mul(0.29).oneMinus()));
      slope.assign(ridge.mul(0.36).add(face.mul(0.21)));
      glow.assign(vec3(0.21, 0.092, 0.025).mul(seam).mul(light));
    })
    .ElseIf(is("bloomvault"), () => {
      const pollen = smoothstep(0.57, 0.77, rush.b).mul(crowns);
      albedo.assign(mix(moss, vec3(0.85, 0.4, 0.32), pollen.mul(0.35)));
      glow.assign(vec3(0.36, 0.14, 0.098).mul(pollen).mul(light));
    })
    .ElseIf(is("stillstone"), () => {
      albedo.assign(ramp(tones, plates.r.mul(0.46).add(fold.mul(0.63)).sub(0.1)));
      slope.assign(ridge.mul(0.6).add(face.mul(0.17)));
      glow.assign(vec3(0.04, 0.29, 0.56).mul(seam).mul(light));
      gloss.assign(0.43);
    })
    .ElseIf(is("lantern-drift"), () => {
      albedo.assign(mix(moss, vec3(0.034, 0.17, 0.21), wet.mul(0.89)));
      glow.assign(vec3(0.19, 0.62, 0.98).mul(rim.mul(0.19).add(lace.mul(0.64))));
      slope.assign(mix(slope, rain.rg.sub(0.5).mul(0.39), wet));
      gloss.assign(0.63);
    })
    .ElseIf(is("frostfall"), () => {
      albedo.assign(ramp(tones, fold.mul(0.69).add(0.21)));
      slope.assign(face.mul(0.25));
      glow.assign(vec3(0.14, 0.21, 0.29).mul(crowns).mul(light));
    })
    .ElseIf(is("pearl-flats"), () => {
      albedo.assign(ramp(tones, rush.b.mul(0.66).add(0.14)));
      slope.assign(rush.rg.sub(0.5).mul(0.46));
    });
  const moon = biome.greaterThanEqual(layerBiomePaint("pearl-flats"));
  const lightWash = moon.select(vec3(0.031, 0.084, 0.11), vec3(0.08, 0.048, 0.024));
  const sky = cloud.b.mul(0.58).add(inward.mul(0.32)).add(0.34);
  glow.addAssign(lightWash.mul(sky));
  albedo.mulAssign(moon.select(vec3(0.9, 1.08, 1.06), vec3(0.94, 1.11, 1.15)));
}

function paintPlates(brush: Brush, molten: Node<"float">): void {
  const { at, time, drift, seen, tones, albedo } = brush;
  const shape = relief(at, plates);
  const split = smoothstep(0.32, 0.08, shape.height).mul(seen);
  albedo.assign(ramp(tones, mix(0.55, shape.height, seen.mul(0.35)).mul(0.75).add(drift.mul(0.15)).add(0.12)));
  albedo.mulAssign(mix(1, 0.88, split));
  brush.slope.assign(shape.slope.mul(0.012).mul(seen));
  const breathe = time.mul(0.9).add(drift.mul(9)).sin().mul(0.3).add(0.7);
  brush.glow.assign(
    EMBER.mul(split.mul(0.35))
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

const Ground = struct({
  biome: "float",
  kind: "float",
  other: "vec3",
  contest: "float",
});

const REACHED_BY_NO_NEIGHBOUR = HEX_INRADIUS - BORDER.blend - BORDER_SWAYS_AT_MOST;
const LAND_HEARS_FROM = HEX_INRADIUS - WAVES_REACH_AT_MOST - BORDER_SWAYS_AT_MOST;
const ANSWERS_WITHIN = HEX_INRADIUS * 2 - LAND_HEARS_FROM;
const ANSWERS_FADE_UNDER = 0.02;

const STEPS_FROM_EVEN_ROW = getNeighborHexes(0, 0);
const STEPS_FROM_ODD_ROW = getNeighborHexes(0, 1);

const cellBeside = ({ col, row }: HexCell, side: number): HexCell => {
  const [fromEven, fromOdd] = [STEPS_FROM_EVEN_ROW[side]!, STEPS_FROM_ODD_ROW[side]!];
  return { col: col.add(mix(fromEven.col, fromOdd.col, oddRow(row))), row: row.add(fromEven.row) };
};

const towardSide = (side: number) => vec2(Math.cos((side * Math.PI) / 3), Math.sin((side * Math.PI) / 3));

interface GroundChoice {
  biomeMap: Texture;
  at: Node<"vec2">;
  fromMiddle: Node<"vec2">;
  drift: Node<"float">;
  inland: Node<"float">;
}

export function chooseGround({ biomeMap, at, fromMiddle, drift, inland }: GroundChoice) {
  return Fn(() => {
    const middle = hexCellOfMiddle(at.sub(fromMiddle));
    const cell = { col: middle.col.toVar(), row: middle.row.toVar() };
    const { biome: ownBiome, kind: ownKind, border } = groundInCell(biomeMap, cell);
    const ownSea = ownKind.equal(G("water"));
    const first = vec3(ownSea.select(-1, HEX_INRADIUS), ownBiome, ownKind).toVar();
    const second = vec3(-1, 0, 0).toVar();
    const wobble = float(0).toVar();
    const exposed = ownSea.and(inland.greaterThanEqual(0));
    const reachFrom = ownSea.select(0, REACHED_BY_NO_NEIGHBOUR).toVar();
    If(exposed.or(border.greaterThan(0.5).and(hexReach(fromMiddle).greaterThan(reachFrom))), () => {
      wobble.assign(
        groundFractalNoise(at.mul(1.6).add(4.1), WOBBLE.octaves)
          .mul(WOBBLE.strength)
          .add(drift.mul(0.65))
          .clamp(-WOBBLE_LIMIT, WOBBLE_LIMIT),
      );
      STEPS_FROM_EVEN_ROW.forEach((_, side) => {
        const reach = dot(fromMiddle, towardSide(side)).toVar();
        If(reach.greaterThan(reachFrom), () => {
          const beside = groundInCell(biomeMap, cellBeside(cell, side));
          const besideBiome = beside.biome.toVar();
          const besideKind = beside.kind;
          const rank = besideBiome
            .greaterThan(0)
            .and(besideKind.notEqual(G("water")))
            .select(reach, -1);
          const candidate = vec3(rank, besideBiome, besideKind).toVar();
          const leads = candidate.x.greaterThan(first.x).toVar();
          const distinct = candidate.y.notEqual(first.y);
          const next = leads.select(first, candidate);
          second.assign(distinct.and(next.x.greaterThan(second.x)).select(next, second));
          first.assign(leads.select(candidate, first));
        });
      });
    });
    const sway = second.y.greaterThan(first.y).select(wobble, wobble.negate()).mul(BORDER.sway);
    const gap = first.x.sub(second.x).sub(sway).toVar();
    const blend = second.x.greaterThanEqual(0).select(smoothstep(BORDER.blend, 0, abs(gap)), 0);
    const across = gap.lessThan(0).and(second.x.greaterThanEqual(0));
    const winner = across.select(second, first).toVar();
    const other = PAINT.element(int(across.select(first.y, second.y))) as unknown as Node<"vec3">;
    return Ground(winner.y, winner.z, other, blend);
  })();
}

const LandHeard = struct({ inland: "float", answer: "vec4", soaked: "vec3", bed: "vec3" });

function landAround(biomeMap: Texture, at: Node<"vec2">) {
  const heard = Fn(() => {
    const fromMiddle = nearestHexLocalPosition(at).toVar();
    const middle = hexCellOfMiddle(at.sub(fromMiddle));
    const cell = { col: middle.col.toVar(), row: middle.row.toVar() };
    const land = float(0).toVar();
    const water = float(0).toVar();
    const shares = float(0).toVar();
    const answer = vec4(0).toVar();
    const soaked = vec3(0).toVar();
    const bed = vec3(0).toVar();
    const hear = (from: HexCell, away: Node<"float">) => {
      const ground = groundInCell(biomeMap, from);
      const biome = ground.biome.toVar();
      const isLand = biome.greaterThan(0).and(ground.kind.notEqual(G("water")));
      const weight = smoothstep(HEX_INRADIUS * 2, 0, away);
      land.addAssign(isLand.select(weight, 0));
      water.addAssign(ground.kind.equal(G("water")).and(biome.greaterThan(0)).select(weight, 0));
      const near = float(ANSWERS_WITHIN).sub(away).max(0);
      const share = isLand.select(near.mul(near), 0).toVar();
      shares.addAssign(share);
      answer.addAssign((SHORE_ANSWER.element(int(biome)) as unknown as Node<"vec4">).mul(share));
      soaked.addAssign((SOAKED.element(int(biome)) as unknown as Node<"vec3">).mul(share));
      bed.addAssign((PAINT.element(int(biome)) as unknown as Node<"vec3">).mul(share));
    };
    hear(cell, fromMiddle.length());
    STEPS_FROM_EVEN_ROW.forEach((_, side) =>
      hear(cellBeside(cell, side), fromMiddle.sub(towardSide(side).mul(HEX_INRADIUS * 2)).length()),
    );
    const all = shares.max(ANSWERS_FADE_UNDER);
    const inland = water.greaterThan(0).select(land.sub(water), 1);
    return LandHeard(inland.mul(SEA_SHELF), answer.div(all), soaked.div(all), bed.div(all));
  })();
  return {
    inland: { kind: "float", node: heard.get("inland") as Node<"float"> },
    answer: { kind: "vec4", node: heard.get("answer") as Node<"vec4"> },
    soaked: { kind: "vec3", node: heard.get("soaked") as Node<"vec3"> },
    bed: { kind: "vec3", node: heard.get("bed") as Node<"vec3"> },
  } as const;
}
