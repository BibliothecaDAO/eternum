import { beastOfPetKind } from "@bibliothecadao/types";
import type { BufferGeometry, DataTexture, PerspectiveCamera, Scene } from "three";
import type { KitPart } from "../structures/realm-kit-primitives";
import type { VisitView } from "./realm-visit";
import type { VillagePet } from "../terrain/village-lanes";
import { petGeometry } from "@/three/structures/freed-pet";
import { combineParts, piece } from "@/three/structures/realm-kit-primitives";

import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  Mesh,
  Vector3,
  MeshStandardMaterial,
  MeshBasicMaterial,
  PlaneGeometry,
  CylinderGeometry,
  Color,
  OctahedronGeometry,
  IcosahedronGeometry,
  RingGeometry,
  Float32BufferAttribute,
} from "three";

const CLEARING_LAYER = 2;

interface CollectionPet extends VillagePet {
  family: string;
  freed: boolean;
}
interface Spot {
  row: CollectionPet;
  point: Vector3;
}
interface Stone {
  members: CollectionPet[];
  x: number;
  z: number;
}
interface Point {
  x: number;
  y: number;
}
export interface ClearingLayout {
  focus: (kind: number) => void;
  pets: (Point & { kind: number })[];
  labels: (Point & { members: CollectionPet[] })[];
}

export function clearingView(
  scene: Scene,
  rows: CollectionPet[],
  mobile: boolean,
  mist: DataTexture["image"],
  show: (layout: ClearingLayout) => void,
): VisitView {
  const sunlight = scene.children.filter((o) => "isLight" in o && !o.layers.isEnabled(CLEARING_LAYER));
  const { earth, lights, spots, stones } = glade(rows, mobile, mist);
  const focus = new Mesh(
    new RingGeometry(0.43, 0.46, 48).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: "#fff3ad" }),
  );
  focus.visible = false;
  function highlight(kind: number) {
    const slot = spots.find((s) => s.row.kind === kind);
    if (!slot) return;
    focus.position.set(slot.point.x, 0.252, slot.point.z);
    focus.visible = true;
  }
  const parts = [earth, lights, focus];
  sunlight.forEach((o) => o.layers.enable(CLEARING_LAYER));
  parts.forEach((o) => o.layers.set(CLEARING_LAYER));
  let saved: { camera: PerspectiveCamera; mask: number } | undefined;
  scene.add(...parts);
  let ready = false;
  return {
    view(camera) {
      saved ??= { camera, mask: camera.layers.mask };
      camera.layers.set(CLEARING_LAYER);
      const stripRoom = mobile ? Math.max(0, 760 / window.innerHeight - 1) : 0;
      const target = new Vector3(0, mobile ? -1.27 - 3 * stripRoom : -0.94, 0);
      const width = Math.max(mobile ? 5.65 : 12.15, camera.aspect * (mobile ? 11.2 + 10 * stripRoom : 7.55));
      const distance = (width * camera.projectionMatrix.elements[5]) / (2 * camera.aspect);
      return { target, position: target.clone().addScaledVector(new Vector3(0, 0.8, 0.6), distance) };
    },
    frame(camera) {
      if (ready) return;
      ready = true;
      camera.updateWorldMatrix(true, false);
      show({ ...layout(camera, spots, stones), focus: highlight });
    },
    dispose() {
      scene.remove(...parts);
      parts.forEach((o) => {
        o.geometry.dispose();
        o.material.dispose();
      });
      if (saved) saved.camera.layers.mask = saved.mask;
      sunlight.forEach((o) => o.layers.disable(CLEARING_LAYER));
    },
  };
}

function layout(camera: PerspectiveCamera, spots: Spot[], stones: Stone[]) {
  function project(point: Vector3) {
    const p = point.project(camera);
    return { x: (1 + p.x) / 2, y: (1 - p.y) / 2 };
  }
  return {
    pets: spots.map(({ row, point }) => ({ ...project(point.clone()), kind: row.kind })),
    labels: stones.map(({ members, x, z }) => ({
      ...project(new Vector3(x, 0.04, z + (members.length === 1 ? 0.96 : 1.13))),
      members,
    })),
  };
}

function glade(rows: CollectionPet[], mobile: boolean, mist: DataTexture["image"]) {
  const stones = familyStones(rows, mobile);
  const ground = mistGround(stones, mist);
  const { stone, fire, pets, spots } = furnishStones(stones);
  const blend = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const earth = new Mesh(mergeGeometries([ground, combineParts(stone), ...pets]), blend);
  earth.receiveShadow = true;
  const lights = new Mesh(combineParts(fire), new MeshBasicMaterial({ vertexColors: true }));
  return { earth, lights, spots, stones };
}

function familyStones(rows: CollectionPet[], mobile: boolean) {
  const width = mobile ? 2.42 : 2.86;
  const cols = mobile ? 2 : 3;
  const families = Map.groupBy(rows, (r) => r.family);
  return [...families.values()].map((members, i) => ({
    members,
    x: ((i % cols) - (cols - 1) / 2) * width + (mobile && i === 4 ? 0.18 : 0),
    z: (Math.floor(i / cols) - (families.size / cols - 1) / 2) * (mobile ? 3.42 : 3.1),
  }));
}

function mistGround(stones: Stone[], mist: DataTexture["image"]) {
  const ground = new PlaneGeometry(17, 16, 58, 56).rotateX(-Math.PI / 2);
  const points = ground.getAttribute("position"),
    colors: number[] = [];
  const noise = (x: number, z: number) =>
    mist.data![
      ((Math.floor(z) + mist.height * 5) % mist.height) * mist.width + ((Math.floor(x) + mist.width * 5) % mist.width)
    ]! / 255;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      z = points.getZ(i),
      n = noise(100 + x * 13 + z * 2, 88 + z * 18 - x * 4);
    const d = Math.min(...stones.map((p) => Math.hypot(x - p.x, z - p.z)));
    const hue = new Color("#201631")
      .lerp(new Color("#9166bf"), n * n)
      .lerp(new Color("#71947b"), Math.max(0, Math.min(1, (1.45 - d) * 2 + n * 0.4)));
    hue.toArray(colors, 3 * i);
    if (Math.abs(x) > 7) points.setX(i, x * 4);
    if (z < -6) points.setZ(i, z + (z + 6) * 4);
    if (z > 6) points.setZ(i, z + (z - 6) * 4);
    points.setY(i, -0.08 + Math.max(0, d - 1.08) * n * 0.16);
  }
  ground.setAttribute("color", new Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  return ground;
}

function furnishStones(stones: Stone[]) {
  const stone: KitPart[] = [],
    fire: KitPart[] = [],
    pets: BufferGeometry[] = [],
    spots: Spot[] = [];
  const metal = "#ffc258",
    pearl = "#fff3ac";
  let seed = 87;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function pad(x: number, z: number, r: number, y: number, h: number, c: string, s = 18) {
    stone.push(piece(new CylinderGeometry(r, r * 1.04, h, s), c, x, y, z));
  }
  function ring(x: number, z: number, r: number, y: number, c: string, w = 0.017) {
    fire.push(piece(new RingGeometry(r - w, r, 48).rotateX(-Math.PI / 2), c, x, y, z));
  }
  for (const { members, x, z } of stones) {
    const whole = members.length > 1 && members.every((r) => r.freed);
    const radius = members.length === 1 ? 0.83 : 1.13;
    pad(x, z, radius, -0.03, 0.15, "#393342");
    pad(x, z, radius * 0.98, 0.06, 0.085, whole ? "#926446" : "#59516d");
    pad(x, z, radius * 0.91, 0.1, 0.045, whole ? "#64464a" : "#453f58");
    ring(x, z, radius * 0.95, 0.109, whole ? metal : "#9683b6", 0.024);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const u = x + Math.sin(a) * radius * 0.96,
        v = z + Math.cos(a) * radius * 0.96;
      fire.push(piece(new OctahedronGeometry(0.048), whole ? pearl : "#c5a6ed", u, 0.124, v));
      const dist = radius + 0.08 + roll() * 0.24,
        b = x + Math.sin(a) * dist,
        c = z + Math.cos(a) * dist;
      if (roll() < 0.45)
        stone.push(piece(new IcosahedronGeometry(0.04 + roll() * 0.12).scale(1, 0.7, 1), "#857294", b, 0.006, c));
      else {
        for (let j = 0; j < 3; j++)
          stone.push(
            piece(
              new OctahedronGeometry(1).scale(0.035, 0.1 + roll() * 0.15, 0.04).rotateZ(j * 0.5 - 0.5),
              roll() > 0.5 ? "#739663" : "#508571",
              b,
              0.04,
              c,
              a,
            ),
          );
        if (i % 4 === 0)
          fire.push(piece(new OctahedronGeometry(0.055), roll() > 0.5 ? "#fbe2a5" : "#e6b6ff", b, 0.18, c));
      }
    }
    for (const [j, row] of members.entries()) {
      const single = members.length === 1;
      const u = x + (single ? 0 : (j - 1) * 0.57),
        v = z + (single ? 0 : j === 1 ? -0.53 : 0.27);
      const r = single ? 0.59 : 0.425;
      pad(u, v, r, 0.165, 0.09, "#272036");
      pad(u, v, r * 0.96, 0.222, 0.044, row.freed ? "#b47636" : "#514364");
      pad(u, v, r * 0.86, 0.249, 0.016, row.freed ? "#714943" : "#302940");
      pad(u, v, r * 0.68, 0.259, 0.004, "#211b2c");
      ring(u, v, r * 0.94, 0.25, row.freed ? metal : "#aa8ecf", row.freed ? 0.031 : 0.012);

      pets.push(petOnStone(row, single, j, u, v));
      spots.push({ row, point: new Vector3(u, 0.56, v) });
    }
  }
  for (let i = 0; i < 132; i++) {
    const x = (roll() - 0.5) * 12,
      z = (roll() - 0.5) * 12;
    if (stones.some((p) => Math.hypot(x - p.x, z - p.z) < 1.36)) continue;
    fire.push(piece(new OctahedronGeometry(0.008 + roll() * 0.021), "#e4beff", x, 0.28 + roll() * 0.7, z));
  }
  return { stone, fire, pets, spots };
}

function petOnStone(row: CollectionPet, single: boolean, j: number, u: number, v: number) {
  const stone = !row.freed && beastOfPetKind(row.kind).model === "golem";
  const pet = petGeometry(row, false);
  pet.computeBoundingBox();
  const box = pet.boundingBox!,
    centre = box.getCenter(new Vector3()),
    span = box.getSize(new Vector3());
  const k = (single ? 1.13 : 0.84) / Math.max(span.x, span.y);
  pet
    .translate(-centre.x, -centre.y, -centre.z)
    .scale(k, k, k)
    .rotateX(stone ? -0.8 : -0.37)
    .rotateY(row.freed || stone ? -u * 0.063 + 0.04 : j === 1 ? 0.79 : -0.74);
  pet.computeBoundingBox();
  pet.translate(u, 0.264 - pet.boundingBox!.min.y, v);
  if (!row.freed) shadeOutline(pet);
  return pet;
}

function shadeOutline(pet: BufferGeometry) {
  const tint = pet.getAttribute("color");
  const normals = pet.getAttribute("normal");
  const shade = new Color("#291c3d");
  const rim = new Color("#c7a8ff");
  const color = new Color();
  for (let i = 0; i < tint.count; i++) {
    const facing = normals.getY(i) * 0.78 + normals.getZ(i) * 0.62;
    color.copy(shade).lerp(rim, Math.pow(Math.max(0, 1 - Math.abs(facing)), 1.6) * 0.8);
    tint.setXYZ(i, color.r, color.g, color.b);
  }
}
