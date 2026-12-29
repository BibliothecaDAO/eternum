import { terrainDetailTile } from "./terrain-detail-tile";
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
import { BORDER, BORDER_SWAYS_AT_MOST, NEVER_SOAKED, SHORE_ANSWERS, WOBBLE } from "./terrain-shore";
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
  layer?: boolean;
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
  const { shore } = strokes;
  return Fn(() => {
    const drift = strokes.drift.toVar();
    const pixel = { across: dFdx(at).toVar(), down: dFdy(at).toVar() };
    const fromMiddle = nearestHexLocalPosition(input.biomeAt).toVar();
    const ground = chooseGround({ biomeMap, at: input.biomeAt, fromMiddle, hasSea: input.sea !== null });
    const inland = ground.get("inland") as Node<"float">;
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
      If(inland.lessThan(0), () => {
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
        .Else(() => paintTufts(brush, biome, kind, input.tuftRelief));

    const contest = (ground.get("contest") as Node<"float">).mul(0.5);
    albedo.assign(mix(albedo, ground.get("other") as Node<"vec3">, contest));
    glow.mulAssign(contest.oneMinus());
    const highland = smoothstep(0.25, 0.8, input.landform);
    albedo.assign(mix(vec3(dot(albedo, LUMA)), albedo, mix(1.1, 0.95, highland)));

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

function paintDepth(brush: Brush, biome: Node<"float">) {
  const { at, drift, tones, albedo, glow, time, slope, gloss } = brush;
  const on = (key: LayerBiome) => biome.equal(layerBiomePaint(key));
  const noise = (p: Node<"vec2">) => texture(terrainDetailTile(), p).level(float(0)).g;
  const grain = noise(at.mul(0.55)).toVar();
  const rise = noise(at.mul(0.095)).toVar();
  const bend = rise.mul(4).add(drift.mul(1.7)).toVar();
  const fleck = smoothstep(0.68, 0.78, grain).toVar();
  const paint = (height: Node<"float">, relief: number, shine: number) => {
    albedo.assign(ramp(tones, height.clamp(0, 1)));
    gloss.assign(shine);
    slope.assign(vec2(grain.sub(0.5), rise.sub(0.5)).mul(relief));
  };
  If(on("glowcap-grove"), () => {
    paintTufts(brush, biome, G("grass"), 0.95);
    albedo.mulAssign(rise.mul(0.62).add(0.76));
    glow.assign(tones.light.mul(fleck.mul(0.21)));
  })
    .ElseIf(on("rootweave"), () => {
      const trail = at.x.mul(4.5).add(at.y.mul(0.7)).add(bend.mul(2));
      const grainLine = trail.mul(3).add(grain.mul(2)).sin();
      const ridge = smoothstep(-0.4, 0.62, trail.sin());
      paint(ridge.mul(0.38).add(grain.mul(0.33)).add(grainLine.mul(0.08)).add(0.12), 0.7, 0.05);
      slope.x.addAssign(trail.cos().mul(0.25));
    })
    .ElseIf(on("bloomvault"), () => {
      const puff = noise(at.mul(0.34).add(rise.mul(0.21)));
      const petals = smoothstep(0.6, 0.78, puff.add(grain.mul(0.16)));
      paint(puff.mul(0.71).add(rise.mul(0.21)).add(petals.mul(0.21)), 0.85, 0.12);
      glow.assign(tones.light.mul(fleck.mul(petals).mul(0.42)));
    })
    .ElseIf(on("amber-seep"), () => {
      const bands = rise.mul(26).add(at.y.mul(2.1)).add(bend);
      const resin = smoothstep(0.65, 0.98, bands.sin());
      const flow = noise(at.mul(0.22).add(vec2(time.mul(-0.012), time.mul(0.014))));
      paint(resin.mul(0.26).add(rise.mul(0.58)).add(grain.mul(0.22)), 0.37, 0.45);
      glow.assign(tones.light.mul(resin.mul(flow).mul(0.33)));
    })
    .ElseIf(on("pearl-flats"), () => {
      const shell = at.x.mul(1.8).add(at.y.mul(4.4)).add(bend.mul(1.7));
      const pearl = smoothstep(-0.72, 0.97, shell.sin());
      paint(pearl.mul(0.27).add(rise.mul(0.52)).add(grain.mul(0.36)), 0.28, 0.32);
      slope.y.addAssign(shell.cos().mul(0.19));
    })
    .ElseIf(on("stillstone"), () => {
      const facets = at.x.add(at.y.mul(0.65)).mul(3).add(rise.mul(3));
      const strata = facets.sin().mul(0.34).add(at.y.mul(5).sub(bend).cos().mul(0.17)).add(0.5);
      paint(strata.mul(5).floor().mul(0.089).add(grain.mul(0.5)).add(0.11), 0.98, 0.16);
    })
    .ElseIf(on("lantern-drift"), () => {
      const plume = noise(at.mul(vec2(0.22, 0.055)).add(vec2(rise.mul(0.18), time.mul(0.007))));
      const dust = smoothstep(0.69, 0.75, grain).mul(smoothstep(0.36, 0.62, plume));
      paint(plume.mul(0.7).add(grain.mul(0.24)), 0.36, 0.35);
      glow.assign(vec3(0.12, 0.62, 0.71).mul(dust.mul(0.54).add(smoothstep(0.62, 0.81, plume).mul(0.16))));
    })
    .Else(() => {
      paintSnow(brush);
      glow.assign(tones.light.mul(fleck.mul(0.28)));
    });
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

const Ground = struct({
  biome: "float",
  kind: "float",
  other: "vec3",
  contest: "float",
  inland: "float",
});

const REACHED_BY_NO_NEIGHBOUR = HEX_INRADIUS - BORDER.blend - BORDER_SWAYS_AT_MOST;
const SHORE_FAR = SEA_SHELF;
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
  hasSea: boolean;
}

function chooseGround({ biomeMap, at, fromMiddle, hasSea }: GroundChoice) {
  return Fn(() => {
    const middle = hexCellOfMiddle(at.sub(fromMiddle));
    const cell = { col: middle.col.toVar(), row: middle.row.toVar() };
    const own = biomeTexelOf(biomeMap, cell).toVar();
    const ownBiome = own.r.mul(255).round();
    const ownKind = own.g.mul(255).round();
    const ownSea = ownKind.equal(G("water"));
    const ownPaint = PAINT.element(int(ownBiome)) as unknown as Node<"vec3">;
    const biome = ownBiome.toVar();
    const kind = ownKind.toVar();
    const claim = float(0.5).toVar();
    const other = ownPaint.toVar();
    const contest = float(0).toVar();
    const wobble = float(0).toVar();
    const coast = hasSea ? shoreAround(ownSea, own.a.greaterThan(0.5)) : null;
    const reachFrom = coast ? coast.reachFrom : float(REACHED_BY_NO_NEIGHBOUR);
    If(own.b.greaterThan(0.5), () => {
      If(hexReach(fromMiddle).greaterThan(reachFrom), () => {
        wobble.assign(groundFractalNoise(at.mul(1.6).add(4.1), WOBBLE.octaves).mul(WOBBLE.strength));
      });
      STEPS_FROM_EVEN_ROW.forEach((_, side) => {
        const reach = dot(fromMiddle, towardSide(side)).toVar();
        If(reach.greaterThan(reachFrom), () => {
          const beside = biomeTexelOf(biomeMap, cellBeside(cell, side)).toVar();
          const besideBiome = beside.r.mul(255).round().toVar();
          const besideKind = beside.g.mul(255).round();
          const besideSea = besideKind.equal(G("water")).toVar();
          const meets = besideBiome.greaterThan(0).and(besideBiome.notEqual(ownBiome)).and(ownSea.and(besideSea).not());
          const leaning = besideBiome.greaterThan(ownBiome).select(wobble, wobble.negate());
          const ours = float(HEX_INRADIUS).sub(reach).sub(leaning.mul(BORDER.sway)).toVar();
          const theirs = meets.select(step(ours, 0), 0).toVar();
          const besidePaint = PAINT.element(int(besideBiome)) as unknown as Node<"vec3">;
          coast?.meet({ ours, biome: besideBiome, sea: besideSea });
          If(theirs.greaterThan(claim), () => {
            claim.assign(theirs);
            biome.assign(besideBiome);
            kind.assign(besideKind);
          });
          const close = meets.select(smoothstep(BORDER.blend, 0, abs(ours)), 0).toVar();
          If(close.greaterThan(contest), () => {
            contest.assign(close);
            const drier = ownSea.select(besidePaint, ownPaint);
            other.assign(mix(besideSea.select(ownPaint, besidePaint), drier, step(0.5, theirs)));
          });
        });
      });
    });
    return Ground(biome, kind, other, contest, coast ? coast.inland() : float(SHORE_FAR));
  })();
}

interface CoastSide {
  ours: Node<"float">;
  biome: Node<"float">;
  sea: Node<"bool">;
}

function shoreAround(ownSea: Node<"bool">, isCoast: Node<"bool">) {
  const toShore = float(SHORE_FAR).toVar();
  return {
    reachFrom: isCoast
      .select(ownSea.select(float(HEX_INRADIUS - SHORE_FAR), float(LAND_HEARS_FROM)), REACHED_BY_NO_NEIGHBOUR)
      .toVar(),
    meet: ({ ours, biome, sea }: CoastSide) => {
      const isAcross = isCoast.and(ownSea.select(biome.greaterThan(0).and(sea.not()), sea));
      toShore.assign(isAcross.select(toShore.min(ours), toShore));
    },
    inland: () => ownSea.select(toShore.negate(), toShore),
  };
}

const LandHeard = struct({ answer: "vec4", soaked: "vec3", bed: "vec3" });

function landAround(biomeMap: Texture, at: Node<"vec2">) {
  const heard = Fn(() => {
    const fromMiddle = nearestHexLocalPosition(at).toVar();
    const middle = hexCellOfMiddle(at.sub(fromMiddle));
    const cell = { col: middle.col.toVar(), row: middle.row.toVar() };
    const shares = float(0).toVar();
    const answer = vec4(0).toVar();
    const soaked = vec3(0).toVar();
    const bed = vec3(0).toVar();
    const hear = (from: HexCell, away: Node<"float">) => {
      const texel = biomeTexelOf(biomeMap, from).toVar();
      const biome = texel.r.mul(255).round().toVar();
      const isLand = biome.greaterThan(0).and(texel.g.mul(255).round().notEqual(G("water")));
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
    return LandHeard(answer.div(all), soaked.div(all), bed.div(all));
  })();
  return {
    answer: { kind: "vec4", node: heard.get("answer") as Node<"vec4"> },
    soaked: { kind: "vec3", node: heard.get("soaked") as Node<"vec3"> },
    bed: { kind: "vec3", node: heard.get("bed") as Node<"vec3"> },
  } as const;
}
