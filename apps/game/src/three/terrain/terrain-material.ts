import type { GroundLights } from "./ground-lights";
import type { TerrainVillageMap } from "./terrain-village-map";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { Vector4, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import type UniformNode from "three/src/nodes/core/UniformNode.js";
import {
  Fn,
  If,
  attribute,
  color,
  float,
  fwidth,
  max,
  mix,
  normalLocal,
  output,
  positionLocal,
  positionWorld,
  positionViewDirection,
  smoothstep,
  texture,
  transformNormalToView,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";

import { atCorners, shadesAtCorners } from "../corner-shading";
import { MAP_MARKS } from "../map-marks";
import { LAYER_BIOME_LOOKS } from "./layer-biomes";
import { cellHash } from "./terrain-cell-hash";
import { layerFloorAir } from "./terrain-mist-node";
import { hexEdgeDistanceFrom, terrainHexEdgeDistance } from "./terrain-hex-node";
import { terrainWaveTile } from "./terrain-detail-tile";
import { groundSurface } from "./terrain-ground-node";
import { riftGroundLook } from "./terrain-rift-node";
import {
  TERRAIN_DEEP_WATER_DEPTH,
  TERRAIN_MIN_RENDERED_WATER_DEPTH,
  TERRAIN_SHALLOW_WATER_DEPTH,
} from "./terrain-water";

export interface TerrainGrid {
  rest: UniformNode<"float", number>;
  focus: UniformNode<"vec4", Vector4>;
}

export const TERRAIN_GRID_NO_FOCUS = 1e6;

export interface TerrainMaterials {
  grid: TerrainGrid;
  land: MeshStandardNodeMaterial;
  layer: MeshStandardNodeMaterial;
  layerRift: MeshStandardNodeMaterial;
  water: MeshStandardNodeMaterial;
  waterMotion: UniformNode<"float", number>;
  groundMotion: UniformNode<"float", number>;
}

export interface WaterAir {
  low: string;
  high: string;
  deep: string;
  power: number;
}

export interface TerrainLook {
  tuftRelief: number;
  water: WaterAir | null;
  land: "land" | "realmLand" | "wildLand";
}

const MAP_TERRAIN_LOOK: TerrainLook = { tuftRelief: 0.022, water: null, land: "land" };
export const REALM_TERRAIN_LOOK: TerrainLook = { ...MAP_TERRAIN_LOOK, land: "realmLand" };

export function createTerrainMaterials(
  biomeMap: Texture,
  villageMap: TerrainVillageMap,
  groundLights: GroundLights,
  look: TerrainLook = MAP_TERRAIN_LOOK,
): TerrainMaterials {
  const grid: TerrainGrid = {
    rest: uniform(MAP_MARKS.grid.deepAtRest, "float"),
    focus: uniform(new Vector4().setScalar(TERRAIN_GRID_NO_FOCUS), "vec4"),
  };
  const waterMotion = uniform(1, "float");
  const groundMotion = uniform(1, "float");
  return {
    grid,
    land: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      grid,
      look.land,
      look.tuftRelief,
    ),
    layer: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      grid,
      "layer",
      look.tuftRelief,
    ),
    layerRift: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      grid,
      "layerRift",
      look.tuftRelief,
    ),
    water: createTerrainWaterMaterial(waterMotion, grid, look.water),
    waterMotion,
    groundMotion,
  };
}

function createTerrainWaterMaterial(
  waterMotion: UniformNode<"float", number>,
  grid: TerrainGrid,
  air: WaterAir | null,
): MeshStandardNodeMaterial {
  const material = new MeshPhysicalNodeMaterial({ metalness: 0, roughness: 0.2, ior: 1.333, specularIntensity: 0.9 });
  material.name = "terrain-water";
  const shore = attribute<"float">("terrainShore", "float");
  const waterDepth = attribute<"float">("terrainWaterDepth", "float").max(TERRAIN_MIN_RENDERED_WATER_DEPTH);
  // Exponential absorption avoids flat shallow/deep bands while retaining readable bathymetry.
  const depthBlend = waterDepth.div(TERRAIN_DEEP_WATER_DEPTH).mul(-1.6).exp().oneMinus();
  const shallowEdge = smoothstep(TERRAIN_MIN_RENDERED_WATER_DEPTH, TERRAIN_SHALLOW_WATER_DEPTH, waterDepth).oneMinus();
  const depthMotion = smoothstep(TERRAIN_MIN_RENDERED_WATER_DEPTH, TERRAIN_SHALLOW_WATER_DEPTH, waterDepth)
    .mul(0.75)
    .add(0.25);
  const waves = createTerrainWaterWaves(waterDepth, depthMotion, waterMotion);
  material.positionNode = positionLocal.add(vec3(0, waves.height, 0));
  const ripple = createRippleSlope(waterMotion);
  const waveNormalView = transformNormalToView(
    waves.normal.add(air ? ripple.mul(1 - air.power * 0.65) : ripple).normalize(),
  );
  material.normalNode = waveNormalView;

  const shelfColor = mix(color("#74d9cf"), color("#2ba7c6"), smoothstep(0.005, 0.1, waterDepth));
  const bathymetryColor = mix(shelfColor, color("#165c96"), smoothstep(0.12, 0.31, waterDepth));
  const shorelineColor = mix(bathymetryColor, color("#a6ead8"), shore.mul(shallowEdge).mul(0.35));
  const fresnel = waveNormalView.dot(positionViewDirection).clamp(0, 1).oneMinus().pow(4).mul(depthMotion);
  const reflectiveColor = mix(shorelineColor, color("#d4efff"), fresnel.mul(0.4));
  const foam = createTerrainWaterFoam(shore, waterDepth, waterMotion);
  const lit = reflectiveColor.add(createShallowBedLight(waterDepth, waterMotion));
  const glitter = createSunGlitter(waterDepth, waterMotion).mul(foam.oneMinus());
  const mirror = air && waterMirror(air, waveNormalView, foam);
  const body = air ? lit.mul(mix(vec3(1), color(air.deep), depthBlend.mul(air.power))) : lit;
  const water = mix(body, color("#f4fbf7"), foam.mul(0.9));
  material.colorNode = shadeTerrainSurface(mirror ? water.mul(mirror.share.oneMinus()) : water, grid);
  material.emissiveNode = mirror ? glitter.add(mirror.seen.mul(mirror.share)) : glitter;
  const waterRoughness = mix(0.26, 0.16, depthBlend).add(shore.mul(shallowEdge).mul(0.06));
  material.roughnessNode = mix(waterRoughness, 0.78, foam).clamp(0.12, 0.78);
  return material;
}

function waterMirror(
  air: WaterAir,
  waveNormalView: Node<"vec3">,
  foam: Node<"float">,
): { share: Node<"float">; seen: Node<"vec3"> } {
  const calm = transformNormalToView(vec3(0, 1, 0))
    .mul(0.86)
    .add(waveNormalView.mul(0.14))
    .normalize();
  const steep = calm.dot(positionViewDirection).clamp(0, 1);
  return {
    share: steep.oneMinus().pow(1.7).mul(0.85).add(0.06).mul(air.power).mul(foam.oneMinus()),
    seen: mix(color(air.low), color(air.high), smoothstep(0.06, 0.5, steep)),
  };
}

function createTerrainWaterWaves(
  waterDepth: Node<"float">,
  depthMotion: Node<"float">,
  waterMotion: UniformNode<"float", number>,
): { height: Node<"float">; normal: Node<"vec3"> } {
  const waterTime = time.mul(waterMotion);
  // Broad crossing swells are resolved by the existing three subdivisions per hex.
  // Crests stay at the gameplay water level; troughs use at most 80% of the available
  // depth, keeping both the seabed and the static selection outline unobstructed.
  const amplitude = waterDepth
    .mul(0.4)
    .min(0.12)
    .mul(smoothstep(0.06, 0.2, waterDepth))
    .mul(waterMotion);
  const primaryPhase = positionLocal.x.mul(1.45).add(positionLocal.z.mul(0.58)).sub(waterTime.mul(1.05));
  const crossPhase = positionLocal.x.mul(-0.63).add(positionLocal.z.mul(1.22)).sub(waterTime.mul(0.83));
  const ripplePhase = positionLocal.x.mul(1.96).add(positionLocal.z.mul(-1.1)).sub(waterTime.mul(1.31));
  const height = primaryPhase
    .sin()
    .mul(0.62)
    .add(crossPhase.sin().mul(0.28))
    .add(ripplePhase.sin().mul(0.1))
    .sub(1)
    .mul(amplitude);
  const swell = atCorners(
    vec2(
      primaryPhase
        .cos()
        .mul(0.62 * 1.45)
        .add(crossPhase.cos().mul(0.28 * -0.63))
        .add(ripplePhase.cos().mul(0.1 * 1.96)),
      primaryPhase
        .cos()
        .mul(0.62 * 0.58)
        .add(crossPhase.cos().mul(0.28 * 1.22))
        .add(ripplePhase.cos().mul(0.1 * -1.1)),
    ).mul(amplitude),
  );
  const slope = shadesAtCorners()
    ? swell
    : swell.add(createFineRippleSlope(primaryPhase, crossPhase, waterTime, depthMotion, waterMotion));
  return { height, normal: vec3(slope.x.negate(), 1, slope.y.negate()).normalize() };
}

function createFineRippleSlope(
  primaryPhase: Node<"float">,
  crossPhase: Node<"float">,
  waterTime: Node<"float">,
  depthMotion: Node<"float">,
  waterMotion: UniformNode<"float", number>,
): Node<"vec2"> {
  const rippleWarp = primaryPhase.sin().mul(1.6).add(crossPhase.sin().mul(1.1));
  const capillaryPhase = positionLocal.x.mul(7.1).add(positionLocal.z.mul(5.3)).add(rippleWarp).sub(waterTime.mul(0.9));
  const capillaryFilter = smoothstep(0.7, 2.4, fwidth(capillaryPhase)).oneMinus();
  const capillarySlope = capillaryPhase.cos().mul(capillaryFilter).mul(0.0004).mul(depthMotion).mul(waterMotion);
  const crossRipplePhase = positionLocal.x
    .mul(-5.8)
    .add(positionLocal.z.mul(8.9))
    .sub(rippleWarp)
    .add(waterTime.mul(0.7));
  const crossRippleFilter = smoothstep(0.7, 2.4, fwidth(crossRipplePhase)).oneMinus();
  const crossRippleSlope = crossRipplePhase.cos().mul(crossRippleFilter).mul(0.0003).mul(depthMotion).mul(waterMotion);
  return vec2(
    capillarySlope.mul(7.1).add(crossRippleSlope.mul(-5.8)),
    capillarySlope.mul(5.3).add(crossRippleSlope.mul(8.9)),
  );
}

function createRippleSlope(waterMotion: UniformNode<"float", number>): Node<"vec3"> {
  const drift = time.mul(waterMotion);
  const at = positionLocal.xz;
  const one = texture(terrainWaveTile(), at.mul(0.23).add(vec2(drift.mul(0.021), drift.mul(0.013)))).rg.sub(0.5);
  const two = texture(terrainWaveTile(), at.yx.mul(0.37).sub(vec2(drift.mul(0.017), drift.mul(-0.024)))).rg.sub(0.5);
  const ripple = one.add(two).mul(waterMotion.mul(0.5).add(0.5));
  return vec3(ripple.x.mul(-0.5), 0, ripple.y.mul(-0.5));
}

function createSunGlitter(waterDepth: Node<"float">, waterMotion: UniformNode<"float", number>): Node<"vec3"> {
  const drift = time.mul(waterMotion);
  const net = (scale: number, flow: Node<"vec2">) =>
    texture(terrainWaveTile(), positionLocal.xz.mul(scale).add(flow)).a;
  const crossing = net(1.37, vec2(drift.mul(0.034), drift.mul(0.021))).mul(
    net(1.91, vec2(drift.mul(-0.027), drift.mul(0.038))),
  );
  const open = smoothstep(TERRAIN_SHALLOW_WATER_DEPTH, TERRAIN_DEEP_WATER_DEPTH, waterDepth).mul(0.7).add(0.3);
  return vec3(0.95, 1, 1)
    .mul(smoothstep(0.66, 0.9, crossing))
    .mul(open)
    .mul(0.9);
}

function createShallowBedLight(waterDepth: Node<"float">, waterMotion: UniformNode<"float", number>): Node<"vec3"> {
  const drift = time.mul(waterMotion);
  const net = (scale: number, flow: Node<"vec2">) =>
    texture(terrainWaveTile(), positionLocal.xz.mul(scale).add(flow)).a;
  const crossing = net(0.23, vec2(drift.mul(0.021), drift.mul(0.013))).mul(
    net(0.37, vec2(drift.mul(-0.017), drift.mul(0.024))),
  );
  const shallow = smoothstep(TERRAIN_DEEP_WATER_DEPTH, TERRAIN_MIN_RENDERED_WATER_DEPTH, waterDepth);
  return vec3(0.3, 0.38, 0.26).mul(crossing).mul(shallow.mul(shallow)).mul(1.4);
}

function createTerrainWaterFoam(
  shore: Node<"float">,
  waterDepth: Node<"float">,
  waterMotion: UniformNode<"float", number>,
): Node<"float"> {
  const waterTime = time.mul(waterMotion);
  const shoreWarp = positionLocal.x.mul(2.7).add(positionLocal.z.mul(1.8)).sin().mul(0.4);
  // Phase travels up the depth contour, so breakers approach every coast instead of cutting across it.
  const incomingPhase = waterDepth.mul(125).add(shoreWarp).add(waterTime.mul(1.25));
  const foamWidth = fwidth(incomingPhase).max(0.08);
  const breakerBand = smoothstep(float(0.8).sub(foamWidth), foamWidth.add(0.8), incomingPhase.sin());
  const breakup = positionLocal.x
    .mul(-5.4)
    .add(positionLocal.z.mul(3.7))
    .add(waterTime.mul(0.19))
    .sin()
    .mul(0.28)
    .add(0.72);
  const surfZone = smoothstep(0.012, 0.075, waterDepth).oneMinus();
  const shorelineWash = smoothstep(0.003, 0.016, waterDepth).oneMinus().mul(0.55);
  return shore.mul(surfZone.mul(breakerBand).mul(breakup).add(shorelineWash)).clamp(0, 1);
}

const LIGHT_HUE_KEPT = 0.06;

function groundLightPool(albedo: Node<"vec3">, light: Node<"vec3">): Node<"vec3"> {
  return albedo.add(LIGHT_HUE_KEPT).mul(light);
}

type GroundMesh = TerrainLook["land"] | "layer" | "layerRift";

interface GroundMeshInputs {
  colour: Node<"vec3">;
  tint: Node<"vec3">;
  climate: Node<"vec3">;
  roughness: Node<"float">;
  stone: Node<"float">;
  rift: Node<"vec3"> | null;
  top: Node<"float">;
}

const RIFT_EDGE_FADE = 0.35;

const riftWithinTile = (rift: Node<"vec3">): Node<"vec3"> =>
  vec3(rift.x, rift.y.mul(smoothstep(0, RIFT_EDGE_FADE, terrainHexEdgeDistance(positionLocal.xz))), rift.z);

const layerInputs = (rift: Node<"vec3"> | null): GroundMeshInputs => ({
  colour: vec3(0),
  tint: vec3(1),
  climate: vec3(0.5),
  roughness: float(0.95),
  stone: float(0),
  rift,
  top: smoothstep(0.5, 0.9, normalLocal.y),
});

const wildLandInputs = (): GroundMeshInputs => ({
  colour: attribute<"vec3">("terrainColor", "vec3"),
  tint: attribute<"vec3">("terrainTint", "vec3"),
  climate: attribute<"vec3">("terrainClimate", "vec3"),
  roughness: attribute<"float">("terrainRoughness", "float").clamp(0.7, 1),
  stone: float(0),
  rift: null,
  top: smoothstep(0.45, 0.72, normalLocal.y),
});

const GROUND_MESH_INPUTS = {
  land: () => ({
    ...wildLandInputs(),
    stone: attribute<"float">("terrainBasaltWeight", "float"),
    rift: attribute<"vec3">("terrainRift", "vec3"),
  }),
  realmLand: wildLandInputs,
  wildLand: wildLandInputs,
  layer: () => layerInputs(null),
  layerRift: () => layerInputs(riftWithinTile(attribute<"vec3">("terrainRift", "vec3"))),
} satisfies Record<GroundMesh, () => GroundMeshInputs>;

function createTerrainGroundMaterial(
  biomeMap: Texture,
  villageMap: TerrainVillageMap,
  groundLights: GroundLights,
  groundMotion: UniformNode<"float", number>,
  grid: TerrainGrid,
  mesh: GroundMesh,
  tuftRelief: number,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 });
  material.name = `terrain-${mesh}-ground`;
  const isLayer = mesh === "layer" || mesh === "layerRift";
  material.userData.layerGround = isLayer;
  const inputs: GroundMeshInputs = GROUND_MESH_INPUTS[mesh]();
  const at = positionLocal.xz;
  const motion = time.mul(groundMotion);
  const surface = groundSurface({
    biomeMap,
    villageMap: mesh === "wildLand" ? null : villageMap,
    at,
    world: positionWorld,
    meshColour: inputs.colour,
    meshTint: inputs.tint,
    top: inputs.top,
    climate: inputs.climate,
    time: motion,
    tuftRelief,
  });
  const painted = { albedo: surface.get("albedo") as Node<"vec3">, glow: surface.get("glow") as Node<"vec3"> };
  const { albedo, glow } = inputs.rift ? overRift(painted, inputs.rift, at, motion) : painted;
  const gloss = surface.get("gloss") as Node<"float">;
  const slope = (surface.get("slope") as Node<"vec2">).mul(inputs.stone.oneMinus());
  const hex = {
    edge: hexEdgeDistanceFrom(surface.get("fromMiddle") as Node<"vec2">),
    quiet: surface.get("paved") as Node<"float">,
  };
  const ground = drawHexGrid(isLayer ? underLayerAir(albedo, inputs.top) : albedo, grid, hex);
  material.colorNode =
    mesh === "land"
      ? withSpireStone(ground, (stone) => drawHexGrid(stone.colour, grid, { edge: hex.edge, quiet: float(0) }))
      : ground;
  material.roughnessNode = mix(inputs.roughness, 0.35, gloss);
  material.emissiveNode = mesh === "land" ? withSpireStone(glow, (stone) => stone.glow) : glow;
  material.outputNode = output.add(vec4(groundLightPool(albedo, atCorners(groundLights.at(positionWorld))), 0));
  material.normalNode = transformNormalToView(normalLocal.add(vec3(slope.x.negate(), 0, slope.y.negate())).normalize());
  return material;
}

interface PaintedGround {
  albedo: Node<"vec3">;
  glow: Node<"vec3">;
}

function overRift(
  { albedo, glow }: PaintedGround,
  rift: Node<"vec3">,
  at: Node<"vec2">,
  motion: Node<"float">,
): PaintedGround {
  const look = riftGroundLook({ rift, albedo, at, time: motion });
  return { albedo: look.get("albedo") as Node<"vec3">, glow: glow.add(look.get("glow") as Node<"vec3">) };
}

function underLayerAir(albedo: Node<"vec3">, top: Node<"float">): Node<"vec3"> {
  const air = layerFloorAir(positionWorld.xz);
  const aired = mix(albedo, air.colour, air.sheets.add(air.haze.mul(0.85)).min(0.9)).add(air.flash);
  return mix(albedo.mul(0.55), aired, top);
}

function shadeTerrainSurface(baseColor: Node<"vec3">, grid: TerrainGrid): Node<"vec3"> {
  return drawHexGrid(liftDarkSurface(baseColor), grid, {
    edge: terrainHexEdgeDistance(positionLocal.xz),
    quiet: float(0),
  });
}

function liftDarkSurface(baseColor: Node<"vec3">): Node<"vec3"> {
  const baseLuminance = baseColor.dot(vec3(0.2126, 0.7152, 0.0722)).clamp(0.001, 1);
  return baseColor.mul(baseLuminance.pow(-0.3));
}

function drawHexGrid(
  surfaceColor: Node<"vec3">,
  grid: TerrainGrid,
  hex: { edge: Node<"float">; quiet: Node<"float"> },
): Node<"vec3"> {
  const { edge: edgeDistance, quiet } = hex;
  const pixelWidth = fwidth(edgeDistance).max(0.001);
  const border = smoothstep(0.004, pixelWidth.mul(MAP_MARKS.grid.widthPixels).add(0.004), edgeDistance).oneMinus();
  const luminance = surfaceColor.dot(vec3(0.2126, 0.7152, 0.0722));
  const darkSurface = smoothstep(0.1, 0.03, luminance);
  const borderColor = mix(
    surfaceColor.mul(MAP_MARKS.grid.darkLine),
    mix(surfaceColor, vec3(1), MAP_MARKS.grid.lightLine),
    darkSurface,
  );
  const near = (point: Node<"vec2">) =>
    smoothstep(MAP_MARKS.grid.focusOuter, MAP_MARKS.grid.focusInner, positionWorld.xz.distance(point));
  const strength = mix(grid.rest, 1, max(near(grid.focus.xy), near(grid.focus.zw)));
  return mix(surfaceColor, borderColor, border.mul(strength).mul(normalLocal.y.abs()).mul(quiet.oneMinus()));
}

function withSpireStone(
  ground: Node<"vec3">,
  stonePart: (stone: ReturnType<typeof spireStone>) => Node<"vec3">,
): Node<"vec3"> {
  return Fn(() => {
    const result = ground.toVar();
    const weight = attribute<"float">("terrainBasaltWeight", "float");
    If(weight.greaterThan(0), () => {
      const stone = spireStone(positionWorld.xz, weight);
      result.assign(mix(result, stonePart(stone), stone.coverage));
    });
    return result;
  })();
}

const SPIRE_STONE = LAYER_BIOME_LOOKS.stillstone;

function spireStone(at: Node<"vec2">, weight: Node<"float">) {
  const [shadow, body] = SPIRE_STONE.tones;
  const threshold = softNoise(at.mul(1.7)).mul(0.5).add(0.25);
  return {
    coverage: smoothstep(threshold.sub(0.12), threshold.add(0.12), weight),
    colour: mix(color(shadow), color(body), softNoise(at.mul(0.35)).mul(0.7).add(0.3)) as unknown as Node<"vec3">,
    glow: color(SPIRE_STONE.glow)
      .mul(motes(at, 3.1, 0.93))
      .mul(0.9) as unknown as Node<"vec3">,
  };
}

function softNoise(at: Node<"vec2">): Node<"float"> {
  const a = at.x.add(at.y.mul(0.6).sin().mul(1.4)).sin();
  const b = at.y.mul(1.3).add(at.x.mul(0.8).cos().mul(1.1)).sin();
  return a.mul(b).mul(0.5).add(0.5);
}

function motes(at: Node<"vec2">, fine: number, rarity: number): Node<"float"> {
  const cell = at.mul(fine).floor();
  const spot = at.mul(fine).fract().sub(0.5).length();
  return smoothstep(0.1, 0.03, spot).mul(smoothstep(rarity, rarity + 0.02, cellHash(cell, 5)));
}
