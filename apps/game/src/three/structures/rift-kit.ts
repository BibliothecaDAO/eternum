import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type Node from "three/src/nodes/core/Node.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import {
  attribute,
  color,
  float,
  fract,
  mix,
  mx_noise_float,
  normalLocal,
  positionLocal,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import { mapAnimationTime } from "../effects/endgame/state";
import { FrostedStandardNodeMaterial } from "../effects/game-map-material-library";
import { sampleActiveBiomeGroundColor } from "../terrain/terrain-ground-node";
import { RIFT_DEPTH, riftPoint, riftStation, sampleRiftGround } from "../terrain/terrain-rift";
import { riftGroundLook } from "../terrain/terrain-rift-node";

const SPARK_COUNT = 64;
const ROCK_COUNT = 22;
const SPARK_RISE = RIFT_DEPTH + 0.5;
const ROCK_SEED = 0x5f3a91;

const VIOLET = color("#9a3cff");
const MAGENTA = color("#f06cff");
const WHITE_HOT = vec3(2.4, 1.8, 3);
const BASALT = color("#2b2230");
const BASALT_LIGHT_HEX = "#4a3d52";
const BASALT_LIGHT = color(BASALT_LIGHT_HEX);

export function createEssenceRiftKit(): GLTF {
  return wrapRiftScene(createRiftRocks(), createRiftSparks());
}

export function createEssenceRiftTileKit(): GLTF {
  return wrapRiftScene(createRiftTileGround(), createRiftRocks(), createRiftSparks());
}

function wrapRiftScene(...parts: Mesh[]): GLTF {
  const scene = new Group();
  scene.name = "procedural-essence-rift";
  scene.add(...parts);
  return {
    animations: [],
    scene,
    scenes: [scene],
    cameras: [],
    asset: { version: "2.0" },
    parser: {} as GLTF["parser"],
    userData: {},
  };
}

function createRiftRocks(): Mesh {
  const random = seededRandom(ROCK_SEED);
  const rocks: BufferGeometry[] = [];
  for (let index = 0; index < ROCK_COUNT; index += 1) {
    const side = index % 2 === 0 ? 1 : -1;
    const t = -0.78 + (1.56 * (index + random() * 0.6)) / ROCK_COUNT;
    rocks.push(createLipRock(t, side, random));
  }
  const geometry = mergeGeometries(rocks)!;
  rocks.forEach((rock) => rock.dispose());
  const mesh = new Mesh(geometry, createRockMaterial());
  mesh.name = "essence-rift:rocks";
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createLipRock(t: number, side: number, random: () => number): BufferGeometry {
  const station = riftStation(t);
  const size = 0.02 + random() * random() * 0.06;
  const { x, z } = riftPoint(station, side * (station.halfWidth + size * (0.3 + random() * 0.6)));
  const rock = new IcosahedronGeometry(1, 1).toNonIndexed();
  const position = rock.getAttribute("position");
  const jitter = new Map<string, number>();
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    const key = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)]
      .map((axis) => Math.round(axis * 1000))
      .join(":");
    if (!jitter.has(key)) jitter.set(key, 0.72 + random() * 0.5);
    const push = jitter.get(key)!;
    position.setXYZ(vertex, position.getX(vertex) * push, position.getY(vertex) * push, position.getZ(vertex) * push);
  }
  rock.scale(size * (1 + random() * 0.6), size * (0.5 + random() * 0.45), size * (0.8 + random() * 0.5));
  rock.rotateZ(side * (0.2 + random() * 0.35));
  rock.rotateY(random() * Math.PI);
  rock.translate(x, sampleRiftGround(x, z).offset - size * 0.4, z);
  rock.computeVertexNormals();
  const glow = new Float32Array(position.count);
  for (let vertex = 0; vertex < position.count; vertex += 1) {
    glow[vertex] = sampleRiftGround(position.getX(vertex), position.getZ(vertex)).glow;
  }
  rock.setAttribute("aRiftGlow", new Float32BufferAttribute(glow, 1));
  return rock;
}

function createRockMaterial(): FrostedStandardNodeMaterial {
  const material = new FrostedStandardNodeMaterial({ roughness: 0.88, metalness: 0.02 });
  material.name = "Essence rift lip rock";
  material.flatShading = true;
  const grain = mx_noise_float(positionWorld.mul(9)).mul(0.5).add(0.5);
  const dust = smoothstep(0.55, 0.9, normalLocal.y);
  const ground = sampleActiveBiomeGroundColor(positionWorld.xz, vec3(...new Color(BASALT_LIGHT_HEX).toArray()));
  material.colorNode = mix(mix(BASALT, BASALT_LIGHT, grain), ground.mul(0.45), dust.mul(0.3));
  const facingCrack = smoothstep(0.6, -0.2, normalLocal.y);
  const breath = mapAnimationTime.mul(0.9).sin().mul(0.25).add(0.75);
  material.emissiveNode = VIOLET.mul(attribute<"float">("aRiftGlow", "float").pow(2))
    .mul(facingCrack)
    .mul(breath)
    .mul(0.9);
  return material;
}

function createRiftSparks(): Mesh {
  const random = seededRandom(ROCK_SEED + 1);
  const centers: number[] = [];
  const corners: number[] = [];
  const sparks: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index < SPARK_COUNT; index += 1) {
    const station = riftStation(-0.85 + random() * 1.7);
    const { x, z } = riftPoint(station, (random() - 0.5) * station.halfWidth);
    const spark = [random(), 0.02 + random() * 0.03, random()];
    const base = centers.length / 3;
    for (const [cornerX, cornerY] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      centers.push(x, 0, z);
      corners.push(cornerX, cornerY);
      sparks.push(...spark);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(centers, 3));
  geometry.setAttribute("aCorner", new Float32BufferAttribute(corners, 2));
  geometry.setAttribute("aSpark", new Float32BufferAttribute(sparks, 3));
  geometry.setIndex(indices);
  const mesh = new Mesh(geometry, createSparkMaterial());
  mesh.name = "essence-rift:sparks";
  mesh.renderOrder = 3;
  return mesh;
}

function createSparkMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  material.name = "Essence rift sparks";
  material.transparent = true;
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  const night = uniform(0, "float");
  material.userData.nightAmount = night;
  const corner = attribute<"vec2">("aCorner", "vec2");
  const spark = attribute<"vec3">("aSpark", "vec3");
  const phase = spark.x;
  const size = spark.y;
  const cycle = fract(mapAnimationTime.mul(float(0.3).add(spark.z.mul(0.25))).add(phase));
  const sway = cycle.mul(6).add(phase.mul(20)).sin().mul(0.025).mul(cycle);
  const rise = cycle.mul(SPARK_RISE).sub(RIFT_DEPTH * 0.9);
  const grow = smoothstep(0, 0.2, cycle).mul(smoothstep(1, 0.55, cycle));
  material.positionNode = positionLocal.add(
    vec3(corner.x.mul(size).add(sway), rise.add(corner.y.mul(size).mul(0.8)), corner.y.mul(size).mul(0.6)),
  );
  const radial = smoothstep(1, 0, corner.length()).pow(2);
  const heat = mix(MAGENTA.mul(1.4), WHITE_HOT, radial);
  material.colorNode = vec3(0);
  material.emissiveNode = heat.mul(radial).mul(grow).mul(night.mul(0.6).add(1)).mul(3);
  material.opacityNode = radial.mul(grow);
  return material;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const RIFT_TILE_STEPS = 32;
const RIFT_TILE_SKIRT = -0.45;
const RIFT_TILE_LIFT = 0.004;
const TILE_FALLBACK_GROUND_HEX = "#6f8a45";

function createRiftTileGround(): Mesh {
  const positions: number[] = [];
  const rift: number[] = [];
  const indices: number[] = [];
  const vertex = (x: number, z: number, skirt = false) => {
    const ground = sampleRiftGround(x, z);
    positions.push(x, skirt ? RIFT_TILE_SKIRT : ground.offset, z);
    rift.push(skirt ? 0 : ground.depth, skirt ? 0 : ground.glow, ground.along);
    return positions.length / 3 - 1;
  };
  const corners = Array.from({ length: 6 }, (_, k) => [
    Math.cos(Math.PI / 6 + (k * Math.PI) / 3),
    Math.sin(Math.PI / 6 + (k * Math.PI) / 3),
  ]);
  for (let wedge = 0; wedge < 6; wedge += 1) {
    const [ax, az] = corners[wedge];
    const [bx, bz] = corners[(wedge + 1) % 6];
    const rows: number[][] = [];
    for (let row = 0; row <= RIFT_TILE_STEPS; row += 1) {
      rows.push([]);
      for (let column = 0; column <= RIFT_TILE_STEPS - row; column += 1) {
        const a = row / RIFT_TILE_STEPS;
        const b = column / RIFT_TILE_STEPS;
        rows[row].push(vertex(ax * a + bx * b, az * a + bz * b));
      }
    }
    for (let row = 0; row < RIFT_TILE_STEPS; row += 1) {
      for (let column = 0; column < RIFT_TILE_STEPS - row; column += 1) {
        indices.push(rows[row][column], rows[row][column + 1], rows[row + 1][column]);
        if (column < RIFT_TILE_STEPS - row - 1)
          indices.push(rows[row + 1][column], rows[row][column + 1], rows[row + 1][column + 1]);
      }
    }
    const top = [vertex(ax, az), vertex(bx, bz)];
    const bottom = [vertex(ax, az, true), vertex(bx, bz, true)];
    indices.push(top[0], bottom[0], top[1], top[1], bottom[0], bottom[1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aRift", new Float32BufferAttribute(rift, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new FrostedStandardNodeMaterial({ roughness: 0.95, metalness: 0, side: DoubleSide });
  const look = riftGroundLook({
    rift: attribute<"vec3">("aRift", "vec3"),
    albedo: sampleActiveBiomeGroundColor(positionWorld.xz, vec3(...new Color(TILE_FALLBACK_GROUND_HEX).toArray())),
    at: positionLocal.xz,
    time: mapAnimationTime,
  });
  material.colorNode = look.get("albedo") as Node<"vec3">;
  material.emissiveNode = look.get("glow") as Node<"vec3">;
  const mesh = new Mesh(geometry, material);
  mesh.name = "essence-rift:tile";
  mesh.position.y = RIFT_TILE_LIFT;
  mesh.receiveShadow = true;
  return mesh;
}
