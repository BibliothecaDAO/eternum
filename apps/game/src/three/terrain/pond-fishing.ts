import type { CaughtFish } from "@bibliothecadao/eternum";
import { getNeighborHexes, type HexPosition } from "@bibliothecadao/types";
import {
  Box3,
  BufferGeometry,
  Frustum,
  Group,
  InstancedMesh,
  Line,
  LineDashedMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  type PerspectiveCamera,
  RingGeometry,
  type Scene,
  SphereGeometry,
  Vector3,
} from "three";
import { KEY_LIGHT_STANDS_FROM_AIM } from "../effects/key-light";
import type { FishingScene } from "../scenes/fishing-scene";
import { BUILDING_TEMPLATE_YAW } from "../scenes/hexception-models";
import { POND_JETTY, POND_WATER_Y } from "../structures/nature-kit";
import { fishGeometry, fishScale } from "../structures/pond-fish";
import { isRealmWallKitPath } from "../structures/realm-view-kit";
import { hexKey, latticeToWorld } from "../utils/hex-lattice";
import type { TerrainSurface } from "./terrain-surface";

function centre(pond: HexPosition) {
  const { x, z } = latticeToWorld(pond.col, pond.row);
  return new Vector3(x, POND_WATER_Y, z);
}
function jetty(pond: HexPosition, offset = 0, height = 0) {
  return new Vector3(POND_JETTY.x + offset, height, POND_JETTY.z)
    .applyAxisAngle(new Vector3(0, 1, 0), BUILDING_TEMPLATE_YAW)
    .add(centre(pond));
}

function waterPath(ponds: readonly HexPosition[], pond: HexPosition) {
  const tiles = new Map(ponds.map((p) => [hexKey(p), p]));
  const start = jetty(pond);
  const paths = [[pond]];
  tiles.delete(hexKey(pond));
  let farthest = paths[0]!;
  let distance = 0;
  for (const path of paths) {
    const last = path.at(-1)!;
    const d = centre(last).distanceToSquared(start);
    if (d > distance) {
      distance = d;
      farthest = path;
    }
    for (const n of getNeighborHexes(last.col, last.row)) {
      if (tiles.delete(hexKey(n))) paths.push([...path, n]);
    }
  }
  const points = farthest.map(centre);
  const end = points.at(-1)!;
  const direction = end
    .clone()
    .sub(points.at(-2) ?? start)
    .normalize();
  return [start.lerp(points[0]!, 0.45), ...points, end.clone().addScaledVector(direction, 0.35)];
}

function along(path: Vector3[], reach: number) {
  const lengths = path.slice(1).map((p, i) => p.distanceTo(path[i]!));
  let distance = lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, reach));
  for (const [i, length] of lengths.entries()) {
    if (distance <= length) return path[i]!.clone().lerp(path[i + 1]!, distance / length);
    distance -= length;
  }
  return path.at(-1)!.clone();
}

function visibleWallIndices(mesh: Mesh, view: Frustum, base: number) {
  const full = mesh.geometry;
  const index = full.index;
  if (!index) return;
  mesh.updateWorldMatrix(true, false);
  const position = full.getAttribute("position");
  const point = new Vector3();
  const bounds = new Box3();
  const visible: number[] = [];
  const block = 64 * 3;
  const shadow = KEY_LIGHT_STANDS_FROM_AIM.clone().divideScalar(-KEY_LIGHT_STANDS_FROM_AIM.y);
  for (let start = 0; start < index.count; start += block) {
    const end = Math.min(start + block, index.count);
    bounds.makeEmpty();
    for (let i = start; i < end; i++) bounds.expandByPoint(point.fromBufferAttribute(position, index.getX(i)));
    bounds.applyMatrix4(mesh.matrixWorld);
    const shadowReach = Math.max(0, bounds.max.y - base);
    bounds.expandByPoint(point.copy(bounds.min).setY(bounds.max.y).addScaledVector(shadow, shadowReach));
    bounds.expandByPoint(point.copy(bounds.max).addScaledVector(shadow, shadowReach));
    if (view.intersectsBox(bounds)) {
      for (let i = start; i < end; i++) visible.push(index.getX(i));
    }
  }
  if (visible.length !== index.count) return visible;
}

function frameWall(mesh: Mesh, view: Frustum, base: number) {
  const visible = visibleWallIndices(mesh, view, base);
  if (!visible) return;
  const full = mesh.geometry;
  if (!visible.length) {
    const wasVisible = mesh.visible;
    mesh.visible = false;
    return () => {
      mesh.visible = wasVisible;
    };
  }
  const clipped = new BufferGeometry();
  clipped.attributes = { ...full.attributes };
  clipped.boundingSphere = full.boundingSphere;
  clipped.setIndex(visible);
  mesh.geometry = clipped;
  return () => {
    mesh.geometry = full;
    clipped.attributes = {};
    clipped.dispose();
  };
}

export class Cast {
  private readonly projection = new Matrix4();
  private readonly framed = new Matrix4();
  private readonly restoreWalls: (() => void)[] = [];
  private readonly root = new Group();
  private readonly points = Array.from({ length: 25 }, () => new Vector3());
  private readonly arc = new Line(
    new BufferGeometry().setFromPoints(this.points),
    new LineDashedMaterial({ color: 0xffe7a5, dashSize: 0.04, gapSize: 0.03 }),
  );
  private readonly ring = new Mesh(
    new RingGeometry(0.9, 1, 32).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ transparent: true, depthWrite: false }),
  );
  private readonly drops = new InstancedMesh(
    new OctahedronGeometry(0.012),
    new MeshBasicMaterial({ color: 0xffe7a5 }),
    9,
  );
  private readonly dropPose = new Matrix4();
  private readonly float = new Mesh(new SphereGeometry(0.034, 12, 8), new MeshBasicMaterial({ color: 0xff4526 }));
  private readonly tip = new Mesh(new SphereGeometry(0.024, 10, 6), new MeshBasicMaterial({ color: 0xfff9df }));
  private readonly shadow = new Mesh(
    new OctahedronGeometry(1),
    new MeshBasicMaterial({ color: 0x173548, transparent: true, opacity: 0.65 }),
  );
  private catch?: Mesh<BufferGeometry, MeshStandardMaterial>;
  private caught?: CaughtFish;
  private readonly path;
  private readonly start;
  private readonly post;

  constructor(
    private readonly scene: Scene,
    surface: TerrainSurface,
    ponds: readonly HexPosition[],
    readonly pond: HexPosition,
  ) {
    this.path = waterPath(ponds, pond);
    this.start = jetty(pond);
    this.post = jetty(pond, POND_JETTY.postOffset, POND_JETTY.postHeight);
    const { x, z } = centre(pond);
    this.root.position.y = surface.sampleHeight(x, z);
    this.tip.position.y = 0.024;
    this.float.add(this.tip);
    this.shadow.scale.set(0.07, 0.002, 0.025);
    this.arc.computeLineDistances();
    this.arc.frustumCulled = false;
    this.drops.frustumCulled = false;
    this.root.add(this.arc, this.float, this.shadow, this.ring, this.drops);
    this.scene.add(this.root);
  }
  viewFromJetty(aspect: number) {
    const end = this.path.at(-1)!;
    const target = this.start.clone().lerp(end, 0.55);
    target.y += this.root.position.y;
    const back = this.start.clone().sub(end);
    const distance = Math.max(1.35, back.length() * 1.2);
    const position = target.clone().addScaledVector(back.normalize(), distance);
    position.y += distance * 0.65;
    if (aspect < 1) position.y += 0.1;
    return { position, target };
  }

  frameJetty(camera: PerspectiveCamera) {
    this.float.scale.setScalar(camera.aspect < 1 ? 1 : 0.7);
    camera.updateWorldMatrix(true, false);
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.framed.equals(this.projection)) return;
    this.framed.copy(this.projection);
    this.resetWalls();
    const view = new Frustum().setFromProjectionMatrix(this.projection, camera.coordinateSystem, camera.reversedDepth);
    this.scene.traverse((object) => {
      if (!isRealmWallKitPath(object.userData.settlementModelPath)) return;
      object.updateWorldMatrix(true, false);
      object.traverse((part) => {
        if (!(part instanceof Mesh)) return;
        const restore = frameWall(part, view, object.matrixWorld.elements[13]);
        if (restore) this.restoreWalls.push(restore);
      });
    });
  }

  private resetWalls() {
    for (const restore of this.restoreWalls) restore();
    this.restoreWalls.length = 0;
  }

  step({ phase, elapsed }: FishingScene, reduced: boolean) {
    const kind = phase.kind;
    this.shadow.visible = kind === "nibble" || kind === "missed" || (kind === "waiting" && elapsed > 1.5);
    this.float.visible = kind === "waiting" || kind === "nibble";
    this.arc.visible = kind === "aiming" || this.float.visible || kind === "bite" || kind === "tug";
    this.ring.visible =
      kind === "bite" ||
      kind === "nibble" ||
      kind === "tug" ||
      kind === "missed" ||
      kind === "kept" ||
      kind === "released" ||
      (kind === "waiting" && elapsed >= 0.35 && elapsed < 0.95);
    this.drops.visible = false;
    if (this.catch) this.catch.visible = false;
    if (kind === "ready") return;
    const target = along(this.path, "reach" in phase ? phase.reach : 0.2);
    if (kind === "aiming") this.aim(target);
    if (this.float.visible) {
      const flying = kind === "waiting" && !reduced && elapsed < 0.35;
      if (flying) this.castPoint(this.float.position, target, elapsed / 0.35);
      else this.float.position.copy(target);
      if (!reduced) {
        const bob =
          kind === "nibble" ? -0.018 * Math.sin(Math.min(1, elapsed / 0.45) * Math.PI) : 0.005 * Math.sin(elapsed * 5);
        this.float.position.y += bob * this.float.scale.y;
      }
    }
    if (this.arc.visible && kind !== "aiming") this.stretchLine(this.float.visible ? this.float.position : target);
    if (this.shadow.visible) {
      this.shadow.position.copy(target);
      this.shadow.position.y += 0.005;
      if (!reduced) {
        const radius =
          kind === "missed" ? elapsed * 0.4 : kind === "waiting" ? 0.065 + 0.03 * Math.sin(elapsed * 3) : 0;
        this.shadow.position.x += Math.cos(elapsed * 2) * radius;
        this.shadow.position.z += Math.sin(elapsed * 2) * radius;
        this.shadow.rotation.y = -elapsed * 2 - Math.PI / 2;
      }
    }
    if (this.ring.visible) {
      const age = kind === "waiting" ? elapsed - 0.35 : elapsed;
      const pulse = reduced ? 0.5 : Math.min(1, age / 0.7);
      this.ring.position.copy(target);
      this.ring.position.y += 0.008;
      const tint =
        phase.kind === "tug" ? (phase.ring === "red" ? 0xff463d : 0x68ff89) : kind === "bite" ? 0xffcb38 : 0xc2ced0;
      if (!reduced && (kind === "bite" || kind === "kept" || kind === "released") && age < 0.45)
        this.splash(target, age / 0.45, tint);
      this.ring.material.color.setHex(tint);
      this.ring.material.opacity = kind === "tug" || kind === "bite" ? 1 : 1 - pulse;
      this.ring.scale.setScalar(0.05 + pulse * (kind === "nibble" ? 0.06 : 0.18));
    }
    if ("fish" in phase) this.land(phase.fish, target, kind === "landed", elapsed, reduced);
  }

  private castPoint(point: Vector3, target: Vector3, fraction: number) {
    point.copy(this.post).lerp(target, fraction);
    point.y += Math.sin(fraction * Math.PI) * 0.35;
  }

  private aim(target: Vector3) {
    const geometry = this.arc.geometry;
    const distances = geometry.getAttribute("lineDistance");
    let length = 0;
    this.points.forEach((point, i) => {
      this.castPoint(point, target, i / (this.points.length - 1));
      if (i) length += point.distanceTo(this.points[i - 1]!);
      distances.setX(i, length);
    });
    distances.needsUpdate = true;
    geometry.setFromPoints(this.points);
    geometry.setDrawRange(0, this.points.length);
  }

  private stretchLine(end: Vector3) {
    const geometry = this.arc.geometry;
    const positions = geometry.getAttribute("position");
    positions.setXYZ(0, this.post.x, this.post.y, this.post.z);
    positions.setXYZ(1, end.x, end.y, end.z);
    positions.needsUpdate = true;
    const distances = geometry.getAttribute("lineDistance");
    distances.setX(1, 0);
    distances.needsUpdate = true;
    geometry.setDrawRange(0, 2);
  }

  private splash(target: Vector3, t: number, tint: number) {
    this.drops.visible = true;
    this.drops.position.copy(target);
    this.drops.material.color.setHex(tint);
    for (let i = 0; i < this.drops.count; i++) {
      const radius = t * (0.1 + 0.05 * (i % 3));
      const height = Math.sin(t * Math.PI) * (0.08 + 0.04 * (i % 4));
      this.dropPose
        .makeScale(1 - t, 2 * (1 - t), 1 - t)
        .setPosition(Math.cos(i * 2.4) * radius, height, Math.sin(i * 2.4) * radius);
      this.drops.setMatrixAt(i, this.dropPose);
    }
    this.drops.instanceMatrix.needsUpdate = true;
  }

  private land(fish: CaughtFish, target: Vector3, landing: boolean, elapsed: number, reduced: boolean) {
    if (!this.caught || !sameFish(this.caught, fish)) {
      this.dropCatch();
      this.catch = new Mesh(fishGeometry(fish), new MeshStandardMaterial({ vertexColors: true }));
      this.root.add(this.catch);
      this.caught = fish;
    }
    const body = this.catch!;
    const t = reduced ? 1 : Math.min(1, elapsed / 0.6);
    const up = landing ? t : 1 - t;
    body.visible = up > 0;
    body.material.transparent = reduced;
    body.material.opacity = reduced && landing ? Math.min(1, elapsed / 0.16) : 1;
    body.position.copy(target).lerp(along(this.path, 0.2), up);
    body.position.y += up * 0.25 + Math.sin(t * Math.PI) * 0.08;
    body.scale.setScalar(0.45 * fishScale(fish.size) * (landing ? 1 : up));
    body.rotation.set(0, Math.atan2(this.start.x - target.x, this.start.z - target.z), Math.sin(t * Math.PI) * 0.4);
  }
  private dropCatch() {
    this.catch?.removeFromParent();
    this.catch?.geometry.dispose();
    this.catch?.material.dispose();
    this.catch = undefined;
    this.caught = undefined;
  }
  dispose() {
    this.resetWalls();
    this.dropCatch();
    this.root.removeFromParent();
    this.drops.dispose();
    for (const part of [this.tip, this.float, this.shadow, this.ring, this.arc, this.drops]) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}

function sameFish(a: CaughtFish, b: CaughtFish) {
  return a.species === b.species && a.size === b.size && a.shimmer === b.shimmer;
}
