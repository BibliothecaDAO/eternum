import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  type Scene,
  TetrahedronGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  abs,
  attribute,
  Fn,
  normalLocal,
  positionLocal,
  sign,
  smoothstep,
  transformNormal,
  uniformArray,
  vec3,
  vec4,
} from "three/tsl";
import MeshStandardNodeMaterial from "three/src/materials/nodes/MeshStandardNodeMaterial.js";
import type { Node } from "three/webgpu";
import { addCrateStack, addSupplyCart } from "../structures/realm-support-kit";
import { combineParts, piece, type KitPart } from "../structures/realm-kit-primitives";
import type { TerrainSurface } from "./terrain-surface";
import {
  plotFront,
  VILLAGE_GATE_ROAD,
  VILLAGE_PATH,
  type StreetCorner,
  type VillageLife,
  type WalkableVillage,
} from "./village-lanes";
import { ASPECT_HEX } from "@/tokens";
import { latticeToWorld } from "../utils/hex-lattice";
import type { HexPosition } from "@bibliothecadao/types";
import { appearance } from "../utils/appearance";
import { PasturePets } from "./pasture-pets";
import { VillageTraffic } from "./village-traffic";

const coats = ["#287862", "#b73632", "#2f5b87", "#bc7934"];
const linen = "#ffe4ab";

function workGear(role: number, shield: string) {
  switch (role) {
    case 0:
      return [
        piece(new ConeGeometry(0.083, 0.043, 4).rotateY(Math.PI / 4), "#efb952", 0, 0.308),
        piece(new OctahedronGeometry(0.055).scale(1, 0.9, 0.93), "#bc6333", -0.052, 0.142, 0.052),
      ];
    case 1:
      return [
        piece(new TetrahedronGeometry(0.067).scale(1.16, 0.73, 1.12).rotateZ(0.12), "#cf3327", 0, 0.297),
        piece(new BoxGeometry(0.079, 0.076, 0.078), linen, -0.076, 0.232, 0.01),
      ];
    case 2:
      return [
        piece(new ConeGeometry(0.067, 0.074, 4).rotateY(Math.PI / 4), "#a5bacd", 0, 0.312),
        piece(new OctahedronGeometry(0.056).scale(0.97, 1.16, 0.39).rotateY(-0.49), shield, -0.058, 0.153, 0.045),
      ];
    default:
      return [
        piece(new CylinderGeometry(0.046, 0.052, 0.04, 4, 1, true), linen, 0, 0.295),
        piece(new OctahedronGeometry(0.052).scale(1.3, 0.72, 0.67).rotateZ(0.21), "#efa343", 0, 0.148, 0.056),
      ];
  }
}

function figure(index: number, seated: boolean, life: VillageLife, gear?: KitPart[]) {
  const role = index % coats.length;
  const { skin, hair, cut, build, height } = appearance(life.realmId + index * 7919);
  const shield = life.aspect === null ? "#bd873a" : ASPECT_HEX[life.aspect];
  const outfit = [
    piece(new CircleGeometry(1, 6).rotateX(-Math.PI / 2).scale(0.075, 1, 0.058), "#624630", 0.018, 0.005),
    ...[-1, 1].map((side) =>
      piece(new TetrahedronGeometry(0.05).scale(0.73, 1.74, 0.98), "#553328", side * 0.024, 0.054),
    ),
    piece(new CylinderGeometry(0.068 * build, 0.054 * build, 0.14, 4, 1, true), coats[role]!, 0, 0.15, 0, Math.PI / 4),
    piece(new OctahedronGeometry(0.055).scale(0.94, 1.12, 1), skin, 0, 0.251, 0.009),
    piece(new TetrahedronGeometry(0.069).scale(1.15, 0.77 + cut * 0.56, 0.89), hair, 0, 0.263, -0.028),
    ...(gear ?? workGear(role, shield)),
  ];
  for (const part of outfit.slice(1)) part.geometry.scale(1, height, 1);
  if (seated) {
    for (const boot of outfit.slice(1, 3)) boot.geometry.rotateX(-Math.PI / 2).translate(0, 0.03, 0.1);
    for (const part of outfit.slice(3)) part.geometry.translate(0, -0.06, 0);
  }
  return combineParts(outfit);
}

export const builderOffset = { x: -0.3, z: 0.08 } as const;

function timberWorker(index: number, life: VillageLife) {
  const worker = figure(index, false, life, [
    piece(new ConeGeometry(0.081, 0.055, 5), "#ebc353", 0, 0.32),
    piece(new BoxGeometry(0.024, 0.21, 0.024), "#734124", 0.095, 0.22, 0.03),
    piece(new BoxGeometry(0.1, 0.052, 0.055), "#435365", 0.095, 0.315, 0.03),
  ])
    .scale(1.15, 1.15, 1.15)
    .translate(builderOffset.x, 0, builderOffset.z);
  const logs: KitPart[] = [];
  for (const z of [-0.16, 0, 0.16]) {
    logs.push(
      piece(new CylinderGeometry(0.06, 0.067, 0.48, 7).rotateZ(Math.PI / 2), "#e4b477", 0.13, 0.07, z),
      piece(new CircleGeometry(0.055, 7).rotateY(-Math.PI / 2), "#ffe6af", -0.111, 0.07, z),
    );
  }
  const stack = combineParts(logs).rotateY(0.23);
  return joinParts(worker, stack);
}

function joinParts(one: BufferGeometry, two: BufferGeometry) {
  const together = mergeGeometries([one, two]);
  one.dispose();
  two.dispose();
  return together;
}

function handcart(index: number, life: VillageLife) {
  const parts: KitPart[] = [
    ...[-1, 0, 1].map((offset) =>
      piece(new BoxGeometry(0.27, 0.07, 0.1), offset === 0 ? "#4d2e25" : "#644131", 0, 0.13, offset * 0.115),
    ),
    piece(new BoxGeometry(0.25, 0.12, 0.035), "#5f3827", 0, 0.2, -0.16),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      piece(new BoxGeometry(0.035, 0.09, 0.35), "#583124", 0.125 * side, 0.19),
      piece(new BoxGeometry(0.03, 0.03, 0.27), "#6c351d", 0.09 * side, 0.138, 0.27),
      piece(new CylinderGeometry(0.1, 0.1, 0.04, 7).rotateZ(Math.PI / 2), "#4c2920", 0.155 * side, 0.1),
      piece(new OctahedronGeometry(0.043), "#e6ac58", 0.18 * side, 0.1),
    );
  }
  const puller = figure(index, false, life, [piece(new ConeGeometry(0.078, 0.064, 5), "#906046", 0, 0.31)]).translate(
    0,
    0,
    0.33,
  );
  return joinParts(puller, combineParts(parts).scale(0.84, 0.9, 0.88));
}

function cargo(wheat: boolean) {
  const bundle: KitPart[] = [];
  for (const side of [-1, 0, 1]) {
    const x = side * 0.072;
    const y = side === 0 ? 0.31 : 0.235;
    if (wheat) {
      bundle.push(
        piece(new CylinderGeometry(0.045, 0.03, 0.27, 5).rotateX(0.78), "#ffe893", x, y),
        piece(new OctahedronGeometry(0.06).scale(0.78, 1.7, 0.75).rotateX(0.98), "#fff4a8", x, y + 0.095, 0.095),
      );
    } else {
      bundle.push(
        piece(new CylinderGeometry(0.055, 0.055, 0.38, 6).rotateX(Math.PI / 2), "#d6a168", x, y),
        piece(new CircleGeometry(0.048, 6), "#fff1be", x, y, 0.191),
      );
    }
  }
  bundle.push(piece(new BoxGeometry(0.245, 0.022, 0.025), "#654020", 0, 0.35, -0.05));
  return combineParts(bundle);
}

function walkingGeometry(figures: BufferGeometry[]) {
  figures.forEach((figure, index) => {
    const vertices = figure.getAttribute("position").count;
    figure.setAttribute("walker", new Float32BufferAttribute(new Float32Array(vertices).fill(index), 1));
  });
  const geometry = mergeGeometries(figures);
  figures.forEach((part) => part.dispose());
  return geometry;
}

function walkingMesh(places: Matrix4[], strides: number[], geometry: BufferGeometry) {
  const material = new MeshStandardNodeMaterial({ vertexColors: true });
  const walker = attribute<"float">("walker", "float").toInt();
  const place = uniformArray(places, "mat4").element(walker) as unknown as Node<"mat4">;
  const stride = uniformArray(strides, "float").element(walker) as unknown as Node<"float">;
  material.positionNode = Fn(() => {
    const body = smoothstep(0.01, 0.09, positionLocal.y);
    const foot = smoothstep(0.005, 0.01, positionLocal.y).mul(body.oneMinus());
    const swing = foot.mul(sign(positionLocal.x)).mul(stride);
    const bob = body.mul(abs(stride)).mul(0.015);
    normalLocal.assign(transformNormal(normalLocal, place));
    return place.mul(vec4(positionLocal.add(vec3(0, bob, swing.mul(0.04))), 1)).xyz;
  })();
  const mesh = new Mesh(geometry, material);
  mesh.name = "Townsfolk";
  mesh.frustumCulled = false;
  return mesh;
}

function waitingGoods({ gateDoor }: WalkableVillage, life: VillageLife, surface: TerrainSurface) {
  const parts: KitPart[] = [];
  if (life.cart) {
    const x = gateDoor.x + VILLAGE_GATE_ROAD.halfWidth + 0.15;
    const z = gateDoor.z + 0.5;
    addSupplyCart(parts, x, surface.sampleHeight(x, z), z, Math.PI);
  }
  for (const plot of life.plots) {
    if (!plot.full) continue;
    const { centre, direction } = plotFront(plot);
    const x = centre.x + direction.x * 0.7 - 0.05;
    const z = centre.z + direction.z * 0.7;
    addCrateStack(parts, x, surface.sampleHeight(x, z), z);
  }
  if (!parts.length) return;
  const mesh = new Mesh(combineParts(parts), new MeshStandardNodeMaterial({ vertexColors: true }));
  mesh.name = "Waiting goods";
  return mesh;
}

function release(mesh?: Mesh<BufferGeometry, MeshStandardNodeMaterial>) {
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
}

export class VillageWalkers {
  readonly pets: PasturePets;
  private readonly traffic = new VillageTraffic();
  private goods?: ReturnType<typeof waitingGoods>;
  private mesh?: ReturnType<typeof walkingMesh>;
  private otherDetail?: BufferGeometry;
  private drawCast?: () => BufferGeometry;
  private resting = 0;
  private cast?: string;
  private square?: StreetCorner;
  private time = 0;
  private readonly builder = new Matrix4();
  private carts: { wagon: Matrix4; goods: Matrix4 }[] = [];
  private places: Matrix4[] = [];
  private strides: number[] = [];
  private reducedMotion = false;
  private readonly ground = new Map<StreetCorner, number>();

  constructor(
    private readonly scene: Scene,
    private readonly surface: TerrainSurface,
  ) {
    this.pets = new PasturePets(surface);
  }

  update(village: WalkableVillage, life: VillageLife, boardRadius: number, free?: HexPosition) {
    const previousPets = this.pets.poses;
    this.pets.update(life, village, this.reducedMotion);
    this.square = village.castleDoor;
    this.traffic.update(village, life, boardRadius);
    release(this.goods);
    this.goods = waitingGoods(village, life, this.surface);
    if (this.goods) this.scene.add(this.goods);
    this.placeWalkers(village, life, previousPets !== this.pets.poses, free);
  }

  showBuilder(free?: HexPosition) {
    if (!free) {
      this.builder.makeTranslation(0, -100, 0);
      return;
    }
    const { x, z } = latticeToWorld(free.col, free.row);
    this.builder.identity().setPosition(x, this.surface.sampleHeight(x, z), z);
  }

  private placeWalkers(village: WalkableVillage, life: VillageLife, petsChanged: boolean, free?: HexPosition) {
    this.ground.clear();
    for (const corner of village.streets.values())
      this.ground.set(corner, this.surface.sampleHeight(corner.x, corner.z));
    const resting = this.traffic.gatherings.length * 2;
    const count = resting + this.traffic.walkers.length;
    this.showBuilder(free);
    const cast = [life.realmId, life.aspect, ...this.traffic.deliveries.map(({ wheat }) => wheat), !!free].join(":");
    if (petsChanged || this.places.length !== count || this.resting !== resting || this.cast !== cast) {
      this.cast = cast;
      this.resting = resting;
      this.releaseCast();
      this.places = Array.from({ length: count }, () => new Matrix4());
      const places = [...this.places, ...this.pets.poses];

      const deliveries = this.traffic.deliveries.map(({ wheat }) => wheat);
      this.carts = deliveries.map(() => {
        const wagon = new Matrix4(),
          goods = new Matrix4();
        places.push(wagon, goods);
        return { wagon, goods };
      });
      if (free) places.push(this.builder);
      this.strides = places.map(() => 0);
      this.drawCast = () => {
        const figures = this.places.map((_, index) => figure(index, index < resting && index % 2 === 0, life));
        figures.push(...this.pets.geometries());
        deliveries.forEach((wheat, i) => figures.push(handcart(count + i, life), cargo(wheat)));
        if (free) figures.push(timberWorker(count + deliveries.length, life));
        return walkingGeometry(figures);
      };
      this.mesh = walkingMesh(places, this.strides, this.drawCast());
      this.scene.add(this.mesh);
    }
    this.traffic.gatherings.forEach((plot, i) => {
      const { centre, direction } = plotFront(plot);
      for (const side of [-1, 1]) {
        const x = centre.x + direction.x * 0.75 + side * direction.z * 0.14;
        const z = centre.z + direction.z * 0.75 - side * direction.x * 0.14;
        const yaw = Math.atan2(direction.x, direction.z) - (side * Math.PI) / 2;
        this.places[2 * i + (side > 0 ? 1 : 0)]!.makeRotationY(yaw).setPosition(x, this.surface.sampleHeight(x, z), z);
      }
    });
    this.pose();
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) this.pets.step(0, true);
    this.pose();
  }

  step(seconds: number, pixelsPerUnit = 0) {
    if (!this.mesh) return;
    if (this.pets.detail(pixelsPerUnit) && this.drawCast) {
      const current = this.mesh.geometry;
      this.mesh.geometry = this.otherDetail ?? this.drawCast();
      this.otherDetail = current;
      if (this.reducedMotion) this.pets.step(0, true);
    }
    if (this.reducedMotion) return;
    this.pets.step(seconds, false);
    this.time += seconds;
    this.traffic.step(seconds);
    this.pose();
  }

  private poseDeliveries() {
    this.carts.forEach(({ wagon, goods }, i) => {
      const { path } = this.traffic.deliveries[i]!;
      const end = path.length - 1;
      const travel = (this.time * 0.36 + end * (i === 0 ? 0.1 : 0.35)) % (2 * end + 2);
      const loaded = travel < end + 1;
      const distance = loaded ? Math.min(travel, end) : Math.max(0, 2 * end + 1 - travel);
      const edge = Math.min(Math.floor(distance), end - 1);
      const from = path[edge]!,
        to = path[edge + 1]!;
      const t = distance - edge;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      const yaw = Math.atan2(to.x - from.x, to.z - from.z) + (loaded ? 0 : Math.PI);
      wagon.makeRotationY(yaw).setPosition(x, this.surface.sampleHeight(x, z), z);
      if (loaded && travel < end + 0.9) goods.copy(wagon);
      else goods.makeTranslation(0, -100, 0);
    });
  }

  private pose() {
    this.poseDeliveries();
    for (let i = 0; i < this.resting; i++) {
      const speaking = !this.reducedMotion && Math.sin(this.time * 2 + (i % 2) * Math.PI) > 0.3;
      this.strides[i] = speaking ? 0.35 * Math.sin(this.time * 9) : 0;
    }
    this.traffic.walkers.forEach(({ path, distance, wait }, walker) => {
      const index = this.resting + walker;
      const edge = Math.min(Math.floor(distance), path.length - 2);
      const from = path[edge]!;
      const to = path[edge + 1]!;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const progress = distance - edge;
      const side = VILLAGE_PATH.halfWidth * 0.4 * Math.min(1, progress * 5, (1 - progress) * 5);
      const across = from === this.square ? 1 - progress : to === this.square ? progress : 0;
      const spread = across * ((walker % 5) - 2) * 0.1;
      const x = from.x + dx * progress + side * dz + spread;
      const z = from.z + dz * progress - side * dx - across * 0.25;
      const y = this.ground.get(from)! * (1 - progress) + this.ground.get(to)! * progress;
      const glance = wait > 0 && !this.reducedMotion ? Math.sin(this.time * 2 + index) * 0.6 : 0;
      this.places[index]!.makeRotationY(Math.atan2(dx, dz) + glance).setPosition(x, y, z);
      this.strides[index] = wait > 0 || this.reducedMotion ? 0 : Math.sin(distance * 10 * Math.PI);
    });
  }

  private releaseCast() {
    release(this.mesh);
    this.otherDetail?.dispose();
    this.otherDetail = undefined;
    this.drawCast = undefined;
    this.mesh = undefined;
  }

  dispose() {
    this.square = undefined;
    this.pets.dispose();
    this.releaseCast();
    release(this.goods);
    this.goods = undefined;
    this.ground.clear();
    this.carts = [];
    this.traffic.deliveries = [];
    this.traffic.walkers = [];
    this.traffic.gatherings = [];
    this.places = [];
    this.strides = [];
  }
}
