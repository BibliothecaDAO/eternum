import { heat as risingHeat, weatherTime } from "../effects/weather-nodes";
import { type DeepGeometryRules, deepMapRadius, deepZoneBounds } from "@bibliothecadao/eternum/game-client";
import { DEEP_LAND_TONES } from "./deep-lands";
import { chooseGround } from "./terrain-ground-node";
import { nearestHexLocalPosition } from "./terrain-hex-node";
import { layerBiomePaint } from "./terrain-biome-map";
import { mapAnimationTime as time } from "../effects/endgame/state";
import { type LayerBiome } from "./layer-biomes";
import type Node from "three/src/nodes/core/Node.js";
import { Vector2, type Texture } from "three";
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
import { terrainDetailTile, terrainWaveTile } from "./terrain-detail-tile";
import { DEEP_MIST, layerFloorAir, mistColour, mistTileLine } from "./terrain-mist-node";

const SQRT3 = Math.sqrt(3);

export const DEEP_PALETTE: Readonly<Record<keyof typeof palette, string>> = palette;

const EDGE_FADE = 8;

const deepFloorUniforms = () => ({
  center: uniform(new Vector2()),
  ringSpacing: uniform(1),
  ashShelf: uniform(0),
  edgeRadius: uniform(36.5),
  edgeFade: uniform(EDGE_FADE),
});

export type DeepFloorUniforms = ReturnType<typeof deepFloorUniforms>;

export const DEEP_FLOOR = deepFloorUniforms();

export function placeDeepFloor(center: { x: number; z: number }, rules: DeepGeometryRules, size: number) {
  DEEP_FLOOR.center.value.set(center.x, center.z);
  DEEP_FLOOR.ringSpacing.value = rules.ring_spacing;
  const { ringRadii } = deepZoneBounds(rules, size);
  DEEP_FLOOR.ashShelf.value = ringRadii.at(-1)! + rules.ring_spacing / 2;
  DEEP_FLOOR.edgeRadius.value = deepMapRadius(rules, size) + 0.5;
  DEEP_FLOOR.edgeFade.value = Math.min(EDGE_FADE, rules.ring_spacing * rules.edge_rings - 1);
}

export function createDeepFloorMaterial(floor: DeepFloorUniforms, biomeMap: Texture): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
  material.name = "terrain-deep-floor";
  const hex = arenaHex(positionWorld.xz.sub(floor.center));
  const top = smoothstep(0.5, 0.9, normalWorld.y);
  const step = floor.ringSpacing;
  const descent = smoothstep(0, max(1, step.mul(3)), hex.norm).oneMinus();
  const heat = smoothstep(3.55, 4.45, hex.norm);
  const tilted = vec2(hex.offset.x.add(hex.offset.y.mul(0.5)), hex.offset.y.sub(hex.offset.x.mul(0.5)));
  const plume = texture(terrainWaveTile(), hex.offset.mul(0.058)).level(float(0));
  const ash = texture(terrainWaveTile(), hex.offset.mul(0.09).add(time.mul(vec2(0.005, 0.003)))).level(float(0));
  const at = positionWorld.xz;
  const land = chooseGround({
    biomeMap,
    at,
    fromMiddle: nearestHexLocalPosition(at),
    drift: plume.b.sub(0.5),
    inland: float(1),
  });
  const biome = land.get("biome") as Node<"float">;
  const is = (name: LayerBiome) => biome.equal(layerBiomePaint(name));
  const shale = is("basalt");
  const dune = is("ash");
  const glass = is("glass");
  const dense = is("fissures");
  const glowstone = is("cinder").or(dense);
  const detail = texture(
    terrainDetailTile(),
    shale.select(tilted.mul(vec2(0.04, 0.12)), hex.offset.mul(dense.select(0.132, 0.077))).add(plume.rg.mul(0.018)),
  ).level(float(0));
  const high = smoothstep(0.04, 0.52, detail.r);
  const worn = smoothstep(0, max(1, step.mul(0.76)), hex.norm).oneMinus();
  const cuts = high.oneMinus().mul(worn.mul(0.7).oneMinus());
  const scar = smoothstep(0.43, 0.68, plume.b.add(detail.g.mul(0.12)));
  const flame = scar.mul(smoothstep(0.32, 0.73, ash.b)).mul(cuts);
  const wind = texture(terrainWaveTile(), tilted.mul(vec2(0.06, 0.32))).level(float(0));
  const wake = wind.a.mul(smoothstep(0.37, 0.71, ash.b)).mul(scar.oneMinus());
  const ember = glowstone.select(flame.mul(0.63).add(cuts.mul(0.18)).mul(heat).mul(dense.select(1, 0.72)), 0);
  const cracked = color(DEEP_LAND_TONES.cinder.body)
    .rgb.mul(detail.g.mul(0.55).add(0.85))
    .mul(cuts.mul(0.65).oneMinus())
    .mul(scar.mul(0.38).oneMinus());
  const drift = smoothstep(0.25, 0.76, plume.b.add(wind.b.sub(0.5).mul(0.48)));
  const lip = smoothstep(0.45, 0.6, drift).mul(smoothstep(0.61, 0.87, drift).oneMinus());
  const crest = drift.mul(0.45).add(0.64).add(lip.mul(0.16));
  const shelfAt = hex.norm.sub(floor.ashShelf).add(plume.b.sub(0.5).mul(1.7)).add(detail.g.sub(0.5).mul(0.5));
  const drop = smoothstep(-1.3, -0.5, shelfAt).mul(smoothstep(-0.15, 0.24, shelfAt).oneMinus());
  const ledge = smoothstep(-0.12, 0.28, shelfAt).mul(smoothstep(0.28, 0.75, shelfAt).oneMinus());
  const sand = color(DEEP_LAND_TONES.ash.body)
    .rgb.mul(crest)
    .mul(wind.b.mul(0.4).add(0.78))
    .mul(cuts.mul(0.53).mul(drift.oneMinus()).oneMinus());
  const obsidian = color(DEEP_LAND_TONES.glass.body).rgb.mul(plume.b.mul(0.93).add(0.52));
  const shelf = color(DEEP_LAND_TONES.basalt.body).rgb.mul(scar.mul(0.49).add(0.44)).mul(cuts.mul(0.48).oneMinus());
  const slab = mix(
    dune.select(
      sand,
      glass.select(
        obsidian,
        shale.select(
          shelf,
          is("coal").select(color(DEEP_LAND_TONES.coal.body).rgb.mul(plume.b.mul(0.32).add(0.82)), cracked),
        ),
      ),
    ),
    land.get("other") as Node<"vec3">,
    (land.get("contest") as Node<"float">).mul(0.5),
  );
  const ground = slab
    .mul(drop.mul(0.68).oneMinus())
    .mul(ledge.mul(0.55).add(1))
    .mul(top.mul(0.5).add(0.5))
    .mul(descent.mul(0.21).oneMinus());
  const air = layerFloorAir(positionWorld.xz, DEEP_MIST);
  const clinging = air.sheets.add(air.haze.mul(0.6)).min(0.65);
  const aired = mix(ground, air.colour, clinging.mul(top));
  const edge = edgeFade(hex, floor);
  material.colorNode = aired.mul(edge.oneMinus());
  material.roughnessNode = glass.select(0.4, float(0.9).sub(worn.mul(0.24)));
  const relief = dune.select(
    wind.rg.sub(0.5).mul(0.27).add(plume.rg.sub(0.5).mul(0.84)),
    glass.select(plume.rg.sub(0.5).mul(0.39), detail.ba.sub(0.5).mul(worn.mul(-0.38).add(0.68))),
  );
  material.normalNode = transformNormalToView(
    normalLocal.add(vec3(relief.x.negate(), 0, relief.y.negate()).mul(top)).normalize(),
  );
  const pool = hex.offset.dot(hex.offset).mul(-0.09).exp();
  const light = color(0xc3bdb3)
    .rgb.mul(pool.mul(0.015))
    .add(vec3(0.65, 0.066, 0.016).mul(ember))
    .add(
      vec3(0.022, 0.026, 0.028)
        .mul(ash.b)
        .add(vec3(0.1, 0.11, 0.13).mul(wake).mul(glass.select(1, 0))),
    )
    .mul(top);
  const wave = hex.norm
    .div(step.max(1))
    .mul(Math.PI * 2)
    .sub(weatherTime.mul(0.32))
    .sin()
    .mul(0.36)
    .add(0.64);
  const heatFront = vec3(1, 0.17, 0.018)
    .mul(high.oneMinus().mul(1.34).add(0.043))
    .mul(wave)
    .mul(scar.mul(0.79).add(0.28))
    .mul(glowstone.select(1, 0.21))
    .mul(smoothstep(2.5, 5.5, hex.norm));
  const flare = heatFront.mul(risingHeat).mul(top).mul(edge.oneMinus());
  material.emissiveNode = mix(
    light.add(flare),
    mistColour(edge.greaterThan(0).select(1, 0), mistTileLine(), DEEP_MIST),
    edge,
  );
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
