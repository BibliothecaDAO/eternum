import {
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
import { PasturePets } from "./pasture-pets";
import { VillageTraffic } from "./village-traffic";

const townsfolk = [
  {
    coat: "#287363",
    hat: () => piece(new ConeGeometry(0.1, 0.06, 6), "#f5b946", 0, 0.25),
    load: () => piece(new OctahedronGeometry(0.07).scale(1, 1.2, 0.7), "#c58437", 0, 0.15, -0.05),
  },
  {
    coat: "#a53b1e",
    hat: () => piece(new CylinderGeometry(0.04, 0.07, 0.05, 3), "#713721", 0, 0.24),
    load: () => piece(new OctahedronGeometry(0.09).scale(0.85, 0.85, 1.4).rotateX(0.3), "#ffe49a", 0.09, 0.21, -0.025),
  },
  {
    coat: "#275798",
    hat: () => piece(new ConeGeometry(0.07, 0.09, 6), "#b1c9d6", 0, 0.27),
    load: () => piece(new OctahedronGeometry(0.08).scale(0.3, 1, 0.8), "#9b2528", 0.06, 0.13, 0.02),
  },
  {
    coat: "#df9a32",
    hat: () => piece(new ConeGeometry(0.08, 0.1, 6).rotateX(-0.4), "#8e3356", 0, 0.26),
    load: () => piece(new CylinderGeometry(0.04, 0.09, 0.13, 4, 1, true), "#713353", 0, 0.1, -0.025),
  },
];

function figure(index: number, seated: boolean) {
  const { coat, hat, load } = townsfolk[index % townsfolk.length]!;
  const outfit = [
    piece(new CircleGeometry(1, 6).rotateX(-Math.PI / 2).scale(0.08, 1, 0.06), "#624630", 0.02, 0.005),
    ...[-1, 1].map((side) => piece(new TetrahedronGeometry(0.05).scale(0.7, 1.4, 1), "#44281b", side * 0.03, 0.04)),
    piece(new CylinderGeometry(0.05, 0.08, 0.12, 4, 1, true), coat, 0, 0.12, 0, Math.PI / 4),
    piece(new OctahedronGeometry(0.07), "#ffba80", 0, 0.2, 0.01),
    hat(),
    load(),
  ];
  if (seated) {
    for (const boot of outfit.slice(1, 3)) boot.geometry.rotateX(-Math.PI / 2).translate(0, 0.03, 0.1);
    for (const part of outfit.slice(3)) part.geometry.translate(0, -0.06, 0);
  }
  const geometry = combineParts(outfit);
  const vertices = geometry.getAttribute("position").count;
  geometry.setAttribute("walker", new Float32BufferAttribute(new Float32Array(vertices).fill(index), 1));
  return geometry;
}

function walkingMesh(places: Matrix4[], strides: number[], resting: number) {
  const figures = places.map((_, index) => figure(index, index < resting && index % 2 === 0));
  const geometry = mergeGeometries(figures);
  figures.forEach((part) => part.dispose());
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
  private readonly pets: PasturePets;
  private readonly traffic = new VillageTraffic();
  private goods?: ReturnType<typeof waitingGoods>;
  private mesh?: ReturnType<typeof walkingMesh>;
  private resting = 0;
  private square?: StreetCorner;
  private time = 0;
  private places: Matrix4[] = [];
  private strides: number[] = [];
  private reducedMotion = false;
  private readonly ground = new Map<StreetCorner, number>();

  constructor(
    private readonly scene: Scene,
    private readonly surface: TerrainSurface,
  ) {
    this.pets = new PasturePets(scene, surface);
  }

  update(village: WalkableVillage, life: VillageLife, boardRadius: number) {
    this.pets.update(life, village.castleDoor, this.reducedMotion);
    this.square = village.castleDoor;
    this.traffic.update(village, life, boardRadius);
    release(this.goods);
    this.goods = waitingGoods(village, life, this.surface);
    if (this.goods) this.scene.add(this.goods);
    this.placeWalkers(village);
  }

  private placeWalkers(village: WalkableVillage) {
    this.ground.clear();
    for (const corner of village.streets.values())
      this.ground.set(corner, this.surface.sampleHeight(corner.x, corner.z));
    const resting = this.traffic.gatherings.length * 2;
    const count = resting + this.traffic.walkers.length;
    if (this.places.length !== count || this.resting !== resting) {
      this.resting = resting;
      release(this.mesh);
      this.places = Array.from({ length: count }, () => new Matrix4());
      this.strides = this.places.map(() => 0);
      this.mesh = walkingMesh(this.places, this.strides, resting);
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

  step(seconds: number) {
    if (!this.mesh || this.reducedMotion) return;
    this.pets.step(seconds, false);
    this.time += seconds;
    this.traffic.step(seconds);
    this.pose();
  }

  private pose() {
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

  dispose() {
    this.square = undefined;
    this.pets.dispose();
    release(this.mesh);
    release(this.goods);
    this.goods = undefined;
    this.mesh = undefined;
    this.ground.clear();
    this.traffic.walkers = [];
    this.traffic.gatherings = [];
    this.places = [];
    this.strides = [];
  }
}
