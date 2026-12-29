import { MAP_RINGS, ringLight, stepsToTheDark } from "./map-rings";
import { depthAir, surfaceAir } from "./terrain-weather";
import type { GroundLights } from "./ground-lights";
import type { TerrainVillageMap } from "./terrain-village-map";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { Vector4, type Texture } from "three";
import type Node from "three/src/nodes/core/Node.js";
import type UniformNode from "three/src/nodes/core/UniformNode.js";
import {
  Discard,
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
  positionGeometry,
  positionLocal,
  positionWorld,
  smoothstep,
  transformNormalToView,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshStandardNodeMaterial } from "three/webgpu";

import { atCorners, handedFromCorners } from "../corner-shading";
import { MAP_MARKS } from "../map-marks";
import { LAYER_BIOME_LOOKS } from "./layer-biomes";
import { cellHash } from "./terrain-cell-hash";
import { layerFloorAir, mistOpening, rollingMist } from "./terrain-mist-node";
import { hexEdgeDistanceFrom, terrainHexEdgeDistance } from "./terrain-hex-node";
import { groundSurface } from "./terrain-ground-node";
import { riftGroundLook } from "./terrain-rift-node";
import { SEA_SHELF, type WaterAir, swellSlope, waterOver } from "./terrain-water-node";

export interface TerrainGrid {
  rest: UniformNode<"float", number>;
  focus: UniformNode<"vec4", Vector4>;
}

export const TERRAIN_GRID_NO_FOCUS = 1e6;

export interface TerrainMaterials {
  grid: TerrainGrid;
  land: MeshStandardNodeMaterial;
  openSea: MeshStandardNodeMaterial;
  layer: MeshStandardNodeMaterial;
  layerRift: MeshStandardNodeMaterial;
  waterMotion: UniformNode<"float", number>;
  groundMotion: UniformNode<"float", number>;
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
  const lines = look.land === "wildLand" ? null : grid;
  const waterMotion = uniform(1, "float");
  const groundMotion = uniform(1, "float");
  const sea = { time: time.mul(waterMotion), air: look.water };
  return {
    grid,
    land: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      lines,
      look.land,
      look.tuftRelief,
      sea,
    ),
    openSea: createOpenSeaMaterial(groundLights, lines, sea),
    layer: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      grid,
      "layer",
      look.tuftRelief,
      null,
    ),
    layerRift: createTerrainGroundMaterial(
      biomeMap,
      villageMap,
      groundLights,
      groundMotion,
      grid,
      "layerRift",
      look.tuftRelief,
      null,
    ),
    waterMotion,
    groundMotion,
  };
}

const LIGHT_HUE_KEPT = 0.06;

function groundLightPool(albedo: Node<"vec3">, light: Node<"vec3">): Node<"vec3"> {
  return albedo.add(LIGHT_HUE_KEPT).mul(light);
}

type GroundMesh = TerrainLook["land"] | "layer" | "layerRift";

interface GroundMeshInputs {
  tint: Node<"vec3">;
  landform: Node<"float">;
  roughness: Node<"float">;
  stone: Node<"float">;
  rift: Node<"vec3"> | null;
  top: Node<"float">;
}

const RIFT_EDGE_FADE = 0.35;

const riftWithinTile = (rift: Node<"vec3">): Node<"vec3"> =>
  vec3(rift.x, rift.y.mul(smoothstep(0, RIFT_EDGE_FADE, terrainHexEdgeDistance(positionLocal.xz))), rift.z);

const layerInputs = (rift: Node<"vec3"> | null): GroundMeshInputs => ({
  tint: vec3(1),
  landform: float(0.5),
  roughness: float(0.95),
  stone: float(0),
  rift,
  top: smoothstep(0.5, 0.9, normalLocal.y),
});

const WILD_MESH = {
  tint: { kind: "vec3", node: attribute<"vec3">("terrainTint", "vec3") },
  landform: { kind: "float", node: attribute<"vec3">("terrainClimate", "vec3").z },
  roughness: { kind: "float", node: attribute<"float">("terrainRoughness", "float") },
} as const;
const SPIRE_MESH = {
  ...WILD_MESH,
  stone: { kind: "float", node: attribute<"float">("terrainBasaltWeight", "float") },
  rift: { kind: "vec3", node: attribute<"vec3">("terrainRift", "vec3") },
} as const;

const landInputs = (mesh: typeof WILD_MESH | typeof SPIRE_MESH): GroundMeshInputs => {
  const handed = handedFromCorners(mesh);
  return {
    stone: float(0),
    rift: null,
    ...handed,
    roughness: handed.roughness.clamp(0.7, 1),
    top: smoothstep(0.45, 0.72, normalLocal.y),
  };
};

const GROUND_MESH_INPUTS = {
  land: () => landInputs(SPIRE_MESH),
  realmLand: () => landInputs(WILD_MESH),
  wildLand: () => landInputs(WILD_MESH),
  layer: () => layerInputs(null),
  layerRift: () => layerInputs(riftWithinTile(attribute<"vec3">("terrainRift", "vec3"))),
} satisfies Record<GroundMesh, () => GroundMeshInputs>;

const landInTheDark = Fn(([lit]: [Node<"vec3">]) => {
  const shade = lit.toVar();
  If(MAP_RINGS.on.greaterThan(0), () => {
    const beyond = stepsToTheDark(positionWorld.xz);
    If(beyond.greaterThan(-1.8), () => {
      const at = positionWorld.xz.sub(MAP_RINGS.centre);
      const billow = rollingMist(at.mul(beyond.greaterThan(0).select(5, 1))).toVar();
      const grey = vec3(billow.mul(billow).mul(0.038).add(0.001));
      If(beyond.greaterThan(0), () => {
        const opening = mistOpening(positionWorld.xz, billow).toVar();
        Discard(opening.lessThan(0.01));
        const cold = lit.mul(vec3(0.92, 0.96, 1));
        shade.assign(mix(grey.mul(0.35), cold, opening));
      }).Else(() => {
        const fade = smoothstep(-1.8, -0.16, beyond);
        const shear = at.x.mul(4).add(at.y.mul(2).sin()).add(at.length().mul(6));
        const cuts = smoothstep(0.55, 1, shear.add(shear.mul(2).sin().mul(0.7)).sin());
        const ash = lit.dot(vec3(0.25, 0.6, 0.15)).mul(0.23);
        const bed = vec3(ash.mul(cuts.mul(0.65).oneMinus()).add(0.004));
        const wall = smoothstep(-1.5, 0.15, beyond.add(billow.mul(0.76)));
        const tongues = smoothstep(0.4, 0.86, billow)
          .mul(smoothstep(-1.6, -0.45, beyond))
          .mul(smoothstep(0.65, 0, beyond));
        const dim = mix(lit, bed.mul(0.54), fade);
        shade.assign(mix(dim, grey, wall.mul(0.46).add(tongues.mul(0.53))));
      });
    });
  });
  return shade;
});

function lightAcrossRings(land: Node<"vec3">) {
  const { danger } = ringLight(positionWorld.xz);
  const warm = vec3(1.17, 1.08, 0.93);
  const first = mix(warm, vec3(0.44, 0.62, 0.86), danger.mul(2).min(1));
  const light = mix(first, vec3(0.14, 0.26, 0.38), danger.mul(2).sub(1).max(0));
  const dry = land.dot(vec3(0.25, 0.62, 0.13)).mul(vec3(0.32, 0.23, 0.19));
  const grass = smoothstep(0.01, 0.13, land.g.sub(land.r.max(land.b)));
  return mix(land, mix(land.mul(light), dry, danger.mul(2).sub(1).max(0).mul(grass).mul(0.33)), MAP_RINGS.on);
}

function createTerrainGroundMaterial(
  biomeMap: Texture,
  villageMap: TerrainVillageMap,
  groundLights: GroundLights,
  groundMotion: UniformNode<"float", number>,
  grid: TerrainGrid | null,
  mesh: GroundMesh,
  tuftRelief: number,
  sea: Sea | null,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.95 });
  material.name = `terrain-${mesh}-ground`;
  const isLayer = mesh === "layer" || mesh === "layerRift";
  material.userData.layerGround = isLayer;
  const inputs: GroundMeshInputs = GROUND_MESH_INPUTS[mesh]();
  const at = positionLocal.xz;
  const motion = time.mul(groundMotion);
  const surface = groundSurface({
    layer: isLayer,
    biomeMap,
    villageMap: mesh === "wildLand" ? null : villageMap,
    at,
    realm: mesh === "realmLand",
    biomeAt: mesh === "realmLand" ? positionGeometry.xz : at,
    meshTint: inputs.tint,
    top: inputs.top,
    landform: inputs.landform,
    roughness: inputs.roughness,
    time: motion,
    tuftRelief,
    sea,
  });
  const painted = { albedo: surface.get("albedo") as Node<"vec3">, glow: surface.get("glow") as Node<"vec3"> };
  if (mesh === "land" || isLayer) painted.albedo = lightAcrossRings(painted.albedo);
  const { albedo, glow } = inputs.rift ? overRift(painted, inputs.rift, at, motion) : painted;
  const slope = (surface.get("slope") as Node<"vec2">).mul(inputs.stone.oneMinus());
  const hex = {
    edge: hexEdgeDistanceFrom(surface.get("fromMiddle") as Node<"vec2">),
    quiet: surface.get("paved") as Node<"float">,
  };
  const ground = drawHexGrid(isLayer ? underLayerAir(albedo, inputs.top) : albedo, grid, hex);
  material.colorNode =
    mesh === "land"
      ? withSpireStone(ground, inputs.stone, (stone) =>
          drawHexGrid(stone.colour, grid, { edge: hex.edge, quiet: float(0) }),
        )
      : ground;
  const roughness = surface.get("roughness") as Node<"float">;
  material.emissiveNode = mesh === "land" ? withSpireStone(glow, inputs.stone, (stone) => stone.glow) : glow;
  let haze: Node<"float"> | undefined;
  if (mesh === "realmLand") {
    const radial = at.sub(villageMap.centre);
    const stretch = smoothstep(18, 24, radial.length()).mul(5);
    material.positionNode = positionLocal.add(vec3(radial.x, 0, radial.y).mul(stretch));
    haze = smoothstep(16, 60, radial.length()).mul(0.65);
  }
  layOnTheGround(
    material,
    groundLights,
    albedo,
    slope,
    roughness,
    haze,
    isLayer ? (surface.get("shelter") as Node<"float">) : undefined,
  );
  return material;
}

interface Sea {
  time: Node<"float">;
  air: WaterAir | null;
}

function createOpenSeaMaterial(
  groundLights: GroundLights,
  grid: TerrainGrid | null,
  { time, air }: Sea,
): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ metalness: 0 });
  material.name = "terrain-open-sea";
  const at = positionLocal.xz;
  const deep = float(SEA_SHELF);
  const water = waterOver({
    at,
    time,
    under: vec3(0),
    depth: deep,
    bed: deep,
    foam: float(0),
    air,
    pixel: null,
    swell: atCorners(swellSlope(at, time)),
  });
  material.colorNode = drawHexGrid(water.albedo, grid, { edge: terrainHexEdgeDistance(at), quiet: float(0) });
  material.emissiveNode = water.glow;
  layOnTheGround(material, groundLights, water.albedo, water.slope, water.roughness);
  return material;
}

function layOnTheGround(
  material: MeshStandardNodeMaterial,
  groundLights: GroundLights,
  albedo: Node<"vec3">,
  slope: Node<"vec2">,
  roughness: Node<"float">,
  haze?: Node<"float">,
  shelter?: Node<"float">,
): void {
  material.roughnessNode = roughness;
  let lit = output.add(vec4(groundLightPool(albedo, atCorners(groundLights.at(positionWorld))), 0));
  if (shelter) {
    const air = depthAir(shelter);
    lit = vec4(lit.rgb.mul(air.tint).add(air.glow), lit.a);
  } else if (!haze) {
    const air = surfaceAir();
    lit = vec4(lit.rgb.mul(air.tint).add(air.glow), lit.a);
    material.roughnessNode = mix(roughness, float(0.18), air.wet.mul(0.8));
  }
  material.outputNode = haze ? mix(lit, vec4(0.72, 0.78, 0.71, 1), haze) : vec4(landInTheDark(lit.rgb), lit.a);
  material.normalNode = transformNormalToView(normalLocal.add(vec3(slope.x.negate(), 0, slope.y.negate())).normalize());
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

function drawHexGrid(
  surfaceColor: Node<"vec3">,
  grid: TerrainGrid | null,
  hex: { edge: Node<"float">; quiet: Node<"float"> },
): Node<"vec3"> {
  if (!grid) return surfaceColor;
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
  weight: Node<"float">,
  stonePart: (stone: ReturnType<typeof spireStone>) => Node<"vec3">,
): Node<"vec3"> {
  return Fn(() => {
    const result = ground.toVar();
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
