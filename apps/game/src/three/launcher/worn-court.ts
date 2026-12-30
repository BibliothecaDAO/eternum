import { BufferGeometry, Color, ConeGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { Spot } from "./grounds";
import { mottleAt, speckleAt } from "./speckle";

const RINGS = 60;
const SPOKES = 180;
const FLATTER = 1.3;
const BEYOND = 1.08;
const LIFT = 0.04;
const TUFTS = 110;
const BLADES = 4;
const TOO_BARE_FOR_GRASS = 0.55;
const DRY_FROM_SEA = 0.5;
const EARTH_FADES_OVER = 0.4;
const EARTH = { light: "#cdbd9f", dark: "#8d7b62" } as const;
const GRASS = "#7d9a45";

interface Court {
  at: Spot;
  reach: number;
  heightAt(x: number, z: number): number;
  distanceToSea(x: number, z: number): number;
}

const clamped = (share: number): number => Math.min(1, Math.max(0, share));

const wornAt = (x: number, z: number, fromMiddle: number): number => {
  const mottle = mottleAt(x * 1.5, z * 1.5) * 0.6 + mottleAt(x * 4, z * 4) * 0.4;
  return clamped(((1 - fromMiddle) * 2.6 + mottle * 1.5 - 1.05) * 2.4);
};

const dryAt = (court: Court, x: number, z: number): number =>
  clamped((court.distanceToSea(x, z) - DRY_FROM_SEA) / EARTH_FADES_OVER);

const spotOn = ({ at: [x, z], reach }: Court, turn: number, share: number): Spot => [
  x + Math.sin(turn) * share * reach,
  z + (Math.cos(turn) * share * reach) / FLATTER,
];

const bareEarth = (court: Court): Mesh => {
  const [spots, paint, faces]: [number[], number[], number[]] = [[], [], []];
  const [light, dark, mixed] = [new Color(EARTH.light), new Color(EARTH.dark), new Color()];
  for (let ring = 0; ring <= RINGS; ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const share = ring / RINGS;
      const [x, z] = spotOn(court, (spoke / SPOKES) * Math.PI * 2, share * BEYOND);
      spots.push(x, court.heightAt(x, z) + LIFT, z);
      const bright = mottleAt(x * 0.9 + 9, z * 0.9) * 0.55 + mottleAt(x * 6, z * 6) * 0.3 + (1 - share) * 0.3;
      mixed.copy(dark).lerp(light, clamped(bright));
      paint.push(mixed.r, mixed.g, mixed.b, ring === RINGS ? 0 : wornAt(x, z, share) * dryAt(court, x, z));
      if (ring === RINGS) continue;
      const [here, out] = [ring * SPOKES, (ring + 1) * SPOKES];
      const next = (spoke + 1) % SPOKES;
      faces.push(here + spoke, out + spoke, out + next, here + spoke, out + next, here + next);
    }
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(spots, 3));
  shape.setAttribute("color", new Float32BufferAttribute(paint, 4));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  const material = new MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.95 });
  const mesh = new Mesh(shape, material);
  mesh.receiveShadow = true;
  return mesh;
};

const bladeAt = (x: number, y: number, z: number, tuft: number, blade: number): BufferGeometry => {
  const tall = 0.13 + speckleAt(tuft, blade) * 0.12;
  const lean = (seed: number) => (speckleAt(seed, tuft) - 0.5) * 0.7;
  const beside = (seed: number) => (speckleAt(tuft, blade + seed) - 0.5) * 0.16;
  return new ConeGeometry(0.022, tall, 3)
    .translate(0, tall / 2, 0)
    .rotateX(lean(blade))
    .rotateZ(lean(blade + 5))
    .translate(x + beside(9), y, z + beside(19));
};

const grassAtTheEdge = (court: Court): Mesh | null => {
  const blades: BufferGeometry[] = [];
  for (let tuft = 0; tuft < TUFTS; tuft++) {
    const share = 0.55 + speckleAt(tuft, 7) * 0.5;
    const [x, z] = spotOn(court, speckleAt(tuft, 3) * Math.PI * 2, share);
    if (wornAt(x, z, share) > TOO_BARE_FOR_GRASS || dryAt(court, x, z) === 0) continue;
    for (let blade = 0; blade < BLADES; blade++) blades.push(bladeAt(x, court.heightAt(x, z), z, tuft, blade));
  }
  if (blades.length === 0) return null;
  const grass = new Mesh(mergeGeometries(blades), new MeshStandardMaterial({ color: GRASS, roughness: 0.9 }));
  grass.castShadow = true;
  return grass;
};

export const wornCourt = (court: Court): Group => {
  const group = new Group();
  group.add(bareEarth(court));
  const grass = grassAtTheEdge(court);
  if (grass) group.add(grass);
  return group;
};
