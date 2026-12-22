import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { BiomeType } from "@bibliothecadao/types";
import {
  AnimationMixer,
  BackSide,
  Box3,
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { color, fract, hash, mix, mx_fractal_noise_float, positionWorld, smoothstep, uv, vec2, vec3 } from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from "three/webgpu";

import { FRONTIER_BEASTS, type FrontierSpecies } from "@/three/structures/frontier-beast";
import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts, cutStoneBlock, piece, type KitPart } from "@/three/structures/realm-kit-primitives";
import { gltfLoader } from "@/three/utils/gltf-loader";

import { castShafts, floatMotes, lightFire, raiseBanner, rollMist, standBrazier } from "./dressing";
import type { Pose } from "./camera-walk";
import { castGlow } from "./glow";
import { landPlace } from "./land";
import type { LandSet } from "./land-set";

const SIDES = [-1, 1] as const;
const STONE = "#b9ae9c";
const PALE = "#d3c8b3";
const DARK = "#7d7365";
const HALF = 3.3;
const SPRING = 5.7;
const APEX = 9;
const CAPITAL = 4.2;
const BAYS = [6.6, 3.6, 0.6, -2.4, -5.4];
const BACK = -7.6;

const arcPoints = (half: number, spring: number, apex: number, steps = 12) =>
  Array.from({ length: steps * 2 + 1 }, (_, index) => {
    const share = index / steps - 1;
    const x = share * half;
    const rise = (1 - Math.abs(share) ** 1.75) ** 0.72;
    return [x, spring + (apex - spring) * rise] as const;
  });

const arch = (half: number, thick: number, depth: number, spring = SPRING, apex = APEX): BufferGeometry => {
  const outer = arcPoints(half + thick, spring, apex + thick);
  const inner = arcPoints(half, spring, apex).reverse();
  const shape = new Shape();
  [...outer, ...inner].forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
};

const lancet = (half: number, foot: number, spring: number, apex: number) => {
  const path = new Path();
  path.moveTo(-half, foot);
  for (const [x, y] of arcPoints(half, spring, apex)) path.lineTo(x, y);
  path.lineTo(half, foot);
  path.closePath();
  return path;
};

const arcade = () => {
  const [near, far] = [BAYS[0]! + 3, BAYS[BAYS.length - 1]! - 2.2];
  const shape = new Shape();
  shape.moveTo(-near, CAPITAL);
  shape.lineTo(-near, SPRING);
  shape.lineTo(-far, SPRING);
  shape.lineTo(-far, CAPITAL);
  for (const z of BAYS.slice().reverse().slice(0, -1)) {
    const middle = -(z + 1.5);
    for (const [x, y] of arcPoints(1.08, CAPITAL, 5.4).reverse()) shape.lineTo(middle + x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.46, bevelEnabled: false });
  geometry.translate(0, 0, -0.23);
  geometry.rotateY(Math.PI / 2);
  return geometry;
};

const column = (x: number, z: number): KitPart[] => [
  piece(cutStoneBlock(1.06, 0.42, 1.06), DARK, x, 0.2, z),
  piece(new CylinderGeometry(0.46, 0.52, 0.22, 12), PALE, x, 0.5, z),
  piece(new CylinderGeometry(0.33, 0.37, 3.1, 12), STONE, x, 2.1, z),
  ...[0, 1, 2, 3].map((shaft) => {
    const turn = (shaft / 4) * Math.PI * 2 + Math.PI / 4;
    return piece(
      new CylinderGeometry(0.11, 0.12, 3.2, 8),
      PALE,
      x + Math.cos(turn) * 0.36,
      2.1,
      z + Math.sin(turn) * 0.36,
    );
  }),
  piece(new CylinderGeometry(0.56, 0.4, 0.34, 12), PALE, x, 3.82, z),
  piece(cutStoneBlock(1.15, 0.26, 1.15), DARK, x, 4.1, z),
];

const stonework = (): KitPart[] => {
  const floor = Array.from({ length: 13 }, (_, col) =>
    Array.from({ length: 22 }, (_, row) =>
      piece(
        cutStoneBlock(0.96, 0.16, 0.96),
        (col + row) % 2 ? "#6f675e" : (col * 7 + row * 3) % 5 ? "#8b8174" : "#978b79",
        (col - 6) * 0.98,
        0,
        10.5 - row * 0.98,
      ),
    ),
  ).flat();
  const back = new Shape([
    ...[
      [-6.4, 0],
      [-6.4, 10],
      [6.4, 10],
      [6.4, 0],
    ].map(([x, y]) => ({ x, y }) as never),
  ]);
  back.holes.push(lancet(0.78, 2.5, 4.5, 6.2));
  for (const side of SIDES) {
    const path = new Path();
    path.setFromPoints(
      lancet(0.42, 2.7, 4, 5.2)
        .getPoints(1)
        .map(({ x, y }) => ({ x: x + side * 1.75, y }) as never),
    );
    back.holes.push(path);
  }
  const wall = new ExtrudeGeometry(back, { depth: 0.5, bevelEnabled: false });
  wall.translate(0, 0, BACK - 0.5);
  return [
    ...floor,
    piece(wall, STONE),
    ...BAYS.flatMap((z) => SIDES.flatMap((side) => column(side * HALF, z))),
    ...BAYS.map((z) => piece(arch(HALF - 0.2, 0.36, 0.5), PALE, 0, 0, z)),
    ...SIDES.map((side) => piece(arcade(), STONE, side * HALF, 0, 0)),
    ...SIDES.map((side) => piece(cutStoneBlock(0.62, 0.16, 18), PALE, side * HALF, SPRING, 1)),
    piece(arch(0.78, 0.2, 0.24, 4.5, 6.2), PALE, 0, 0, BACK + 0.08),
    ...SIDES.map((side) => piece(arch(0.42, 0.15, 0.2, 4, 5.2), PALE, side * 1.75, 0, BACK + 0.08)),
    piece(cutStoneBlock(6, 0.22, 3.2), DARK, 0, 0.14, -5.9),
    piece(cutStoneBlock(5, 0.22, 2.7), STONE, 0, 0.36, -6.1),
    piece(cutStoneBlock(4, 0.22, 2.2), PALE, 0, 0.58, -6.3),
    ...SIDES.map((side) => piece(cutStoneBlock(1.5, 0.95, 1.5), DARK, side * 1.85, 0.5, -3.3)),
    ...SIDES.map((side) => piece(cutStoneBlock(1.62, 0.16, 1.62), PALE, side * 1.85, 1.02, -3.3)),
  ];
};

export const stainedGlass = (wide: number, tall: number, tones: readonly [string, string, string], power: number) => {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, fog: false });
  const at = uv()
    .mul(vec2(wide * 3.4, tall * 2.6))
    .toVar();
  const slant = vec2(at.x.add(at.y), at.x.sub(at.y)).mul(0.72);
  const cell = slant.floor();
  const within = fract(slant).sub(0.5).abs();
  const lead = smoothstep(0.42, 0.46, within.x.max(within.y));
  const pick = hash(cell.x.mul(17).add(cell.y.mul(59)).add(301));
  const pane = mix(
    mix(color(tones[0]), color(tones[1]), smoothstep(0.3, 0.45, pick)),
    color(tones[2]),
    smoothstep(0.72, 0.8, pick),
  );
  const uneven = mx_fractal_noise_float(vec3(at.mul(1.6), 2), 3)
    .mul(0.35)
    .add(0.9);
  const heart = smoothstep(0.75, 0.05, uv().sub(vec2(0.5, 0.55)).length())
    .mul(0.8)
    .add(0.6);
  material.colorNode = mix(pane.mul(uneven).mul(heart).mul(power), color("#1a120c"), lead);
  return new Mesh(new PlaneGeometry(wide, tall), material);
};

export const layCarpet = () => {
  const long = 15.5;
  const material = new MeshStandardNodeMaterial({ roughness: 0.95 });
  const side = uv().x.sub(0.5).abs();
  const trim = smoothstep(0.4, 0.405, side).mul(smoothstep(0.465, 0.46, side));
  const weave = fract(uv().y.mul(long * 1.1));
  const diamond = smoothstep(0.17, 0.15, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const hollow = smoothstep(0.1, 0.12, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const nap = mx_fractal_noise_float(positionWorld.mul(9), 2).mul(0.14).add(1);
  const gold = trim.add(diamond.mul(hollow).mul(0.75)).clamp(0, 1);
  material.colorNode = mix(color("#96202c"), color("#e3a83f"), gold).mul(nap);
  material.metalnessNode = gold.mul(0.4);
  const carpet = new Mesh(new PlaneGeometry(1.8, long), material);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.1, 10.6 - long / 2);
  carpet.receiveShadow = true;
  return carpet;
};

const GILT = new MeshStandardMaterial({ color: "#e9ad45", metalness: 0.75, roughness: 0.32, flatShading: true });
const VELVET = new MeshStandardMaterial({ color: "#a3232f", roughness: 0.9 });
const IRON = new MeshStandardMaterial({ color: "#3b312b", metalness: 0.6, roughness: 0.5 });

const buildThrone = () => {
  const throne = new Group();
  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number) => {
    const part = new Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    throne.add(part);
  };
  add(new BoxGeometry(1.2, 0.5, 0.95), GILT, 0, 0.25, 0);
  add(new BoxGeometry(0.95, 0.16, 0.8), VELVET, 0, 0.56, 0.05);
  add(new BoxGeometry(1.16, 1.9, 0.2), GILT, 0, 1.4, -0.42);
  add(new BoxGeometry(0.84, 1.45, 0.08), VELVET, 0, 1.35, -0.3);
  const peak = new CylinderGeometry(0.02, 0.6, 0.62, 4);
  peak.rotateY(Math.PI / 4);
  peak.scale(1.12, 1, 0.26);
  add(peak, GILT, 0, 2.64, -0.42);
  for (const side of SIDES) {
    add(new BoxGeometry(0.18, 0.42, 0.95), GILT, side * 0.56, 0.75, 0);
    add(new SphereGeometry(0.13, 12, 8), GILT, side * 0.56, 1.02, 0.42);
    add(new CylinderGeometry(0.08, 0.1, 2.5, 8), GILT, side * 0.6, 1.3, -0.42);
    add(new SphereGeometry(0.14, 12, 8), GILT, side * 0.6, 2.62, -0.42);
  }
  return throne;
};

const hangChandelier = (wide: number) => {
  const group = new Group();
  const ring = new Mesh(new TorusGeometry(wide, 0.05, 8, 28), IRON);
  ring.rotation.x = Math.PI / 2;
  const chain = new Mesh(new CylinderGeometry(0.025, 0.025, 3, 6), IRON);
  chain.position.y = 1.5;
  group.add(ring, chain);
  for (let candle = 0; candle < 8; candle++) {
    const turn = (candle / 8) * Math.PI * 2;
    const wax = new Mesh(
      new CylinderGeometry(0.05, 0.06, 0.2, 8),
      new MeshStandardMaterial({ color: "#f5e6c4", emissive: "#a55a1c" }),
    );
    wax.position.set(Math.cos(turn) * wide, 0.14, Math.sin(turn) * wide);
    const flame = lightFire(0.16, { deep: "#ff8f2b", bright: "#fff0c4" });
    flame.position.set(Math.cos(turn) * wide, 0.24, Math.sin(turn) * wide);
    group.add(wax, flame);
    if (candle % 2) continue;
    const stay = new Mesh(new CylinderGeometry(0.018, 0.018, Math.hypot(wide, 0.9), 5), IRON);
    stay.position.set((Math.cos(turn) * wide) / 2, 0.45, (Math.sin(turn) * wide) / 2);
    stay.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(-Math.cos(turn) * wide, 0.9, -Math.sin(turn) * wide).normalize(),
    );
    group.add(stay);
  }
  return group;
};

const castStatue = async (species: FrontierSpecies, tall: number) => {
  const gltf = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
  const figure = clone(gltf.scene);
  const idle = gltf.animations.find(({ name }) => /idle/i.test(name)) ?? gltf.animations[0];
  if (idle) {
    const mixer = new AnimationMixer(figure);
    mixer.clipAction(idle).play();
    mixer.update(0.3);
  }
  const bronze = new MeshStandardMaterial({ color: "#d69a45", metalness: 0.55, roughness: 0.42 });
  figure.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.material = bronze;
    part.castShadow = part.receiveShadow = true;
    part.frustumCulled = false;
  });
  figure.updateMatrixWorld(true);
  const size = new Box3().setFromObject(figure, true).getSize(new Vector3());
  figure.scale.multiplyScalar(Math.min(tall / size.y, 1.75 / size.x));
  return figure;
};

async function raiseHall(order: IconMeaning) {
  const hall = new Group();
  const stone = finishedMesh(combineParts(stonework()), createProcgenMasonryMaterial(), "Hall stone");
  hall.add(stone, layCarpet());

  const ceiling = new Mesh(
    arch(HALF + 0.1, 0.2, 20, SPRING, APEX + 0.15),
    new MeshStandardMaterial({ color: "#6e6459", roughness: 1, side: DoubleSide }),
  );
  ceiling.position.z = 2;
  const sides = SIDES.map((side) => {
    const wall = new Mesh(
      new PlaneGeometry(20, 10),
      new MeshStandardMaterial({ color: "#7a6f62", roughness: 1, side: DoubleSide }),
    );
    wall.rotation.y = -side * Math.PI * 0.5;
    wall.position.set(side * 5.6, 4, 2);
    return wall;
  });
  const behind = new Mesh(
    new BoxGeometry(60, 60, 60),
    new MeshBasicNodeMaterial({ color: "#0d0a0b", side: BackSide, fog: false }),
  );
  hall.add(ceiling, behind, ...sides);

  const heart = stainedGlass(1.56, 3.8, ["#ffd37a", "#49d2c0", "#fff4cf"], 1.15);
  heart.position.set(0, 4.4, BACK - 0.2);
  hall.add(heart);
  for (const side of SIDES) {
    const pane = stainedGlass(0.84, 2.6, ["#ffb75a", "#2fa89e", "#ffe9b0"], 1.05);
    pane.position.set(side * 1.75, 3.95, BACK - 0.2);
    hall.add(pane);
    for (const z of [5.1, 2.1, -0.9, -3.9]) {
      const window = stainedGlass(1.1, 2.5, ["#ffc46c", "#f08f48", "#ffe7a8"], side < 0 ? 1.5 : 0.75);
      window.rotation.y = -side * Math.PI * 0.5;
      window.position.set(side * 5.54, 3, z);
      hall.add(window);
    }
    const statue = await castStatue(side < 0 ? "minotaur" : "hydra", 2);
    statue.position.set(side * 1.85, 1.1, -3.3);
    statue.rotation.y = -side * 0.5;
    hall.add(statue);
    const brazier = standBrazier(1.15);
    brazier.position.set(side * 1.75, 0.1, -0.4);
    hall.add(brazier);
    const fire = castGlow("#ff9440", 2.6, 0.5);
    fire.position.set(side * 1.75, 0.13, -0.2);
    hall.add(fire);
    for (const z of [0.6, -5.4]) {
      const banner = await raiseBanner(order, z > 0 ? "#0c5f74" : "#8d1f2c", 1.1, new Vector3(0, 1, 0));
      banner.children.filter((_, index) => index === 0 || index === 2).forEach((pole) => (pole.visible = false));
      banner.position.set(side * (HALF - 0.52), 0.72, z);
      banner.rotation.y = -side * 0.62;
      hall.add(banner);
    }
  }
  const throne = buildThrone();
  throne.position.set(0, 0.68, -6.4);
  hall.add(throne);
  for (const [z, wide] of [
    [1.6, 0.95],
    [-2.6, 0.8],
  ] as const) {
    const chandelier = hangChandelier(wide);
    chandelier.position.set(0, 5, z);
    hall.add(chandelier);
  }
  hall.add(
    castShafts(
      [
        { from: new Vector3(0, 5.6, BACK), to: new Vector3(0.5, 0, 2.4), wide: 2.6 },
        ...[2.1, -0.9, -3.9].map((z) => ({
          from: new Vector3(-5.4, 4.6, z),
          to: new Vector3(1.2, 0, z + 1.2),
          wide: 1.9,
        })),
      ],
      { color: "#ffca7c", power: 0.3 },
    ),
    floatMotes(new Vector3(0, 0.3, -1), new Vector3(6, 5, 9), 160, {
      color: "#ffd08a",
      power: 3,
      size: 0.045,
      rise: 0.02,
      flicker: 0.5,
    }),
    rollMist([{ at: new Vector3(0, 0.7, -6.8), wide: 9, tall: 1.8 }], { color: "#ffcf93", power: 0.08 }),
  );
  for (const part of [ceiling, ...sides, behind]) part.castShadow = false;
  return hall;
}

const HALL_LAND: LandSet = {
  light: { at: [0, 3.4, -3.6], tint: "#ffd9a0", power: 16, reach: 12 },
  key: "launcher-great-hall",
  mood: "candle",
  bounds: { col: [-6, 6], row: [-6, 6] },
  biomeAt: () => BiomeType.Grassland,
  clear: () => true,
  pieces: [],
  troops: [],
  towers: [],
  spires: [],
  async dress({ add, heightAt }) {
    const hall = await raiseHall("order-brilliance");
    hall.position.y = heightAt(0, 0) + 0.25;
    add(hall);
  },
};

const HALL_POSES = {
  desktop: { target: [1.5, 2.6, -3], distance: 10.4, tilt: 87, turn: 2, fov: 48 },
  phone: { target: [0, 1.1, -3], distance: 11.4, tilt: 84, turn: 0, fov: 60 },
} as const satisfies Record<string, Pose>;

export const hallPlace = landPlace(HALL_LAND, ({ phone }) => HALL_POSES[phone ? "phone" : "desktop"]);
