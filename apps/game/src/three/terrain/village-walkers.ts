import {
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
import { combineParts, piece } from "../structures/realm-kit-primitives";
import type { TerrainSurface } from "./terrain-surface";
import { VILLAGE_PATH, type VillageLife, type WalkableVillage } from "./village-lanes";
import { VillageTraffic } from "./village-traffic";

const townsfolk = [
  { coat: "#287363", hat: "#f5b946", brim: 0.1, crown: 0.06, pack: "#c58437" },
  { coat: "#a53b1e", hat: "#713721", brim: 0.06, crown: 0.08, pack: "#efcb8b" },
  { coat: "#275798", hat: "#b1c9d6", brim: 0.07, crown: 0.09, pack: "#9b2528" },
  { coat: "#df9a32", hat: "#8e3356", brim: 0.08, crown: 0.1, pack: "#56364a" },
];

function figure(index: number) {
  const { coat, hat, brim, crown, pack } = townsfolk[index % townsfolk.length]!;
  const geometry = combineParts([
    piece(new CircleGeometry(1, 6).rotateX(-Math.PI / 2).scale(0.08, 1, 0.06), "#624630", 0.02, 0.005),
    ...[-1, 1].map((side) => piece(new TetrahedronGeometry(0.05).scale(0.7, 1.4, 1), "#44281b", side * 0.03, 0.04)),
    piece(new CylinderGeometry(0.05, 0.08, 0.12, 4, 1, true), coat, 0, 0.12, 0, Math.PI / 4),
    piece(new OctahedronGeometry(0.07), "#ffba80", 0, 0.2, 0.01),
    piece(new ConeGeometry(brim, crown, 6), hat, 0, 0.22 + crown / 2),
    piece(new OctahedronGeometry(0.06).scale(1, 1.2, 0.7), pack, 0, 0.15, -0.05),
  ]);
  const vertices = geometry.getAttribute("position").count;
  geometry.setAttribute("walker", new Float32BufferAttribute(new Float32Array(vertices).fill(index), 1));
  return geometry;
}

function walkingMesh(places: Matrix4[], strides: number[]) {
  const figures = places.map((_, index) => figure(index));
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

export class VillageWalkers {
  private traffic?: VillageTraffic;
  private mesh?: ReturnType<typeof walkingMesh>;
  private places: Matrix4[] = [];
  private strides: number[] = [];
  private reducedMotion = false;

  constructor(
    private readonly scene: Scene,
    private readonly surface: TerrainSurface,
  ) {}

  update(village: WalkableVillage, life: VillageLife, boardRadius: number) {
    this.traffic = new VillageTraffic(village, life, boardRadius);
    const count = this.traffic.walkers.length;
    if (this.places.length !== count) {
      this.releaseMesh();
      this.places = Array.from({ length: count }, () => new Matrix4());
      this.strides = this.places.map(() => 0);
      this.mesh = walkingMesh(this.places, this.strides);
      this.scene.add(this.mesh);
    }
    this.pose();
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    this.pose();
  }

  step(seconds: number) {
    if (!this.traffic || this.reducedMotion) return;
    this.traffic.step(seconds);
    this.pose();
  }

  private pose() {
    this.traffic?.walkers.forEach(({ path, distance, wait }, index) => {
      const edge = Math.min(Math.floor(distance), path.length - 2);
      const from = path[edge]!;
      const to = path[edge + 1]!;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const side = VILLAGE_PATH.halfWidth * 0.4;
      const x = from.x + dx * (distance - edge) + side * dz;
      const z = from.z + dz * (distance - edge) - side * dx;
      const y = this.surface.sampleHeight(x, z);
      this.places[index]!.makeRotationY(Math.atan2(dx, dz)).setPosition(x, y, z);
      this.strides[index] = wait > 0 || this.reducedMotion ? 0 : Math.sin(distance * 10 * Math.PI);
    });
  }

  private releaseMesh() {
    if (!this.mesh) return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh = undefined;
  }

  dispose() {
    this.releaseMesh();
    this.traffic = undefined;
    this.places = [];
    this.strides = [];
  }
}
