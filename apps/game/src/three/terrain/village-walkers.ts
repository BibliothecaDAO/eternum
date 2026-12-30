import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Frustum,
  Sphere,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  type Scene,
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
import { SHARED_PROP_PALETTE } from "../structures/building-motion-material";
import { waitingDonkeys } from "../structures/pack-donkeys";
import { addCrateStack } from "../structures/realm-support-kit";
import { combineParts, piece, type KitPart } from "../structures/realm-kit-primitives";
import type { TerrainSurface } from "./terrain-surface";
import {
  cornerKey,
  FOOT_WIDTH,
  front,
  type StreetCorner,
  type VillageLife,
  type WalkableVillage,
} from "./village-lanes";
import { latticeToWorld } from "../utils/hex-lattice";
import type { HexPosition } from "@bibliothecadao/types";
import { builderOffset, villager } from "../structures/villager";
import { villageShadows } from "./village-shadows";
import { PasturePets } from "./pasture-pets";
import { VillageTraffic, along, advance, cartFits, streetRoute } from "./village-traffic";

function timberWorker(index: number, realm: number, close: boolean) {
  const worker = villager(realm, index, close, "hammer")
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

function handcart(index: number, realm: number, close: boolean) {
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
  const puller = villager(realm, index, close, "cart").translate(0, 0, 0.33);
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
  const index = geometry.index!;
  let offset = 0;
  const slots = figures.map((figure) => {
    if (!figure.boundingSphere) figure.computeBoundingSphere();
    const bounds = figure.boundingSphere!;
    bounds.radius += 0.05;
    const end = offset + figure.index!.count;
    const indices = index.array.slice(offset, end);
    offset = end;
    figure.dispose();
    return { bounds, indices, visible: true };
  });
  const sphere = new Sphere();
  function showIn(view: Frustum, places: Matrix4[]) {
    let changed = false;
    for (const [i, slot] of slots.entries()) {
      const visible = view.intersectsSphere(sphere.copy(slot.bounds).applyMatrix4(places[i]!));
      if (slot.visible !== visible) changed = true;
      slot.visible = visible;
    }
    if (!changed) return;
    let count = 0;
    for (const { visible, indices } of slots) {
      if (!visible) continue;
      index.array.set(indices, count);
      count += indices.length;
    }
    geometry.setDrawRange(0, count);
    index.needsUpdate = true;
  }
  return Object.assign(geometry, { showIn });
}

function walkingMesh(places: Matrix4[], strides: number[], geometry: ReturnType<typeof walkingGeometry>) {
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
  const view = new Frustum();
  const projection = new Matrix4();
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    view.setFromProjectionMatrix(projection, camera.coordinateSystem);
    mesh.geometry.showIn(view, places);
  };
  return mesh;
}

function waitingGoods(
  { bridges }: WalkableVillage,
  life: VillageLife,
  surface: TerrainSurface,
  donkeys: ReturnType<typeof waitingDonkeys>,
) {
  const parts: KitPart[] = [];
  for (const [i, { from, to }] of bridges.entries()) {
    const x = (from.x + to.x) / 2,
      z = (from.z + to.z) / 2;
    parts.push(
      piece(
        new BoxGeometry(0.32, 0.04, Math.hypot(to.x - from.x, to.z - from.z) + 0.01),
        i % 2 ? SHARED_PROP_PALETTE.timber : SHARED_PROP_PALETTE.timberLight,
        x,
        surface.sampleHeight(x, z) + 0.012,
        z,
        Math.atan2(to.x - from.x, to.z - from.z),
      ),
    );
  }
  for (const donkey of donkeys) parts.push(...donkey.parts);
  for (const plot of life.plots) {
    if (!plot.full) continue;
    const centre = latticeToWorld(plot.col, plot.row);
    const direction = front(plot.facing);
    const x = centre.x + direction.x * 0.5 - 0.06;
    const z = centre.z + direction.z * 0.5 - 0.02;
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
  private shadows?: ReturnType<typeof villageShadows>;
  private otherDetail?: ReturnType<typeof walkingGeometry>;
  private preparing?: { figures: Generator<BufferGeometry>; ready: BufferGeometry[] };
  private resting = 0;
  private planning?: ReturnType<VillageTraffic["update"]>;
  private cast?: string;
  private time = 0;
  private timber?: ReturnType<typeof latticeToWorld>;
  private readonly builder = new Matrix4();
  private delivery = 0;
  private carts: {
    line: { x: number; z: number }[];
    wagon: Matrix4;
    goods: Matrix4;
    distance: number;
    loaded: boolean;
    wait: number;
  }[] = [];
  private places: Matrix4[] = [];
  private strides: number[] = [];
  private reducedMotion = false;

  constructor(
    private readonly scene: Scene,
    private readonly surface: TerrainSurface,
  ) {
    this.pets = new PasturePets(surface);
  }

  update(village: WalkableVillage, life: VillageLife, boardRadius: number, free?: HexPosition) {
    const previousPets = this.pets.poses;
    this.pets.update(life, village, this.reducedMotion);
    const previous = this.traffic.deliveries;
    this.planning = this.traffic.update(village, life, boardRadius);
    const capacity = this.planning.next().value;
    if (typeof capacity !== "number") throw new Error("Missing village capacity");
    if (!capacity) this.planning = undefined;
    this.reserveCartStops();
    this.updateCarts(previous);
    release(this.goods);
    const donkeys = life.cart ? waitingDonkeys(village.gateDoor.x, village.gateDoor.z, this.surface) : [];
    this.goods = waitingGoods(village, life, this.surface, donkeys);
    if (this.goods) this.scene.add(this.goods);
    this.placeWalkers(village, life, previousPets !== this.pets.poses, capacity, free);
    const parent = this.mesh ?? (life.cart ? this.goods : undefined);
    if (!parent) {
      this.shadows?.mesh.removeFromParent();
      return;
    }
    if (!this.shadows) {
      this.shadows = villageShadows(
        life.realmId,
        this.places,
        this.pets.poses,
        this.carts,
        free ? this.builder : undefined,
        this.surface,
      );
      this.shadows.update();
    }
    if (parent !== this.shadows.mesh.parent) parent.add(this.shadows.mesh);
    this.shadows.groundDonkeys(donkeys);
  }

  private updateCarts(previous: VillageTraffic["deliveries"]) {
    const active = this.carts[this.delivery];
    this.carts = this.traffic.deliveries.map(({ path, wheat }) => {
      const index = previous.findIndex((old) => old.wheat === wheat && cornerKey(old.path[0]!) === cornerKey(path[0]!));
      const cart = this.carts[index] ?? {
        wagon: new Matrix4(),
        goods: new Matrix4(),
        distance: 0,
        loaded: true,
        wait: 0,
        line: [],
      };
      cart.line = this.traffic.cartLine(path);
      if (!cart.loaded) cart.line.reverse();
      cart.distance = Math.min(cart.distance, path.length - 1);
      return cart;
    });
    this.delivery = active ? Math.max(0, this.carts.indexOf(active)) : 0;
  }

  private reserveCartStops() {
    const trips = this.traffic.deliveries;
    if (trips.length < 2) return;
    for (const [i, trip] of trips.entries()) {
      const other = trips[1 - i]!.path;
      const door = trip.path[0]!;
      const clear = (p: StreetCorner) => other.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > 0.9);
      if (clear(door)) continue;
      const nearby = new Set([door]);
      let bay: StreetCorner | undefined;
      for (const p of nearby) {
        if (clear(p)) {
          bay = p;
          break;
        }
        for (const q of p.links)
          if (!nearby.has(q) && Math.hypot(q.x - door.x, q.z - door.z) < 1.8 && cartFits(p, q)) nearby.add(q);
      }
      if (!bay) {
        trips.pop();
        return;
      }
      trip.path.unshift(...streetRoute(bay, door).slice(0, -1));
    }
  }

  showBuilder(visible: boolean) {
    if (visible && this.timber) {
      const { x, z } = this.timber;
      this.builder.makeTranslation(x, this.surface.sampleHeight(x, z), z);
    } else this.builder.makeTranslation(0, -100, 0);
    if (this.reducedMotion) this.shadows?.update();
  }

  private placeWalkers(
    village: WalkableVillage,
    life: VillageLife,
    petsChanged: boolean,
    capacity: number,
    free?: HexPosition,
  ) {
    const seats = this.seats(village);
    const resting = seats.length;
    const count = resting + capacity;
    this.timber = free && latticeToWorld(free.col, free.row);
    this.showBuilder(true);
    const cast = [
      life.realmId,
      ...this.traffic.deliveries.map(({ path, wheat }) => cornerKey(path[0]!) + wheat),
      !!free,
    ].join(":");
    if (petsChanged || this.places.length !== count || this.resting !== resting || this.cast !== cast) {
      this.cast = cast;
      this.resting = resting;
      this.releaseCast();
      this.places = Array.from({ length: count }, () => new Matrix4());
      const places = [...this.places, ...this.pets.poses];

      const deliveries = this.traffic.deliveries.map(({ wheat }) => wheat);
      for (const { wagon, goods } of this.carts) places.push(wagon, goods);
      if (free) places.push(this.builder);
      if (!places.length) return;
      this.strides = places.map(() => 0);
      this.pets.detail(0);
      const castAt = (close: boolean) => this.figures(life.realmId, close, deliveries, !!free);
      this.mesh = walkingMesh(places, this.strides, walkingGeometry([...castAt(false)]));
      this.preparing = { figures: castAt(true), ready: [] };
      this.scene.add(this.mesh);
    }
    this.poseDeliveries();
    seats.forEach(({ x, z, yaw }, i) =>
      this.places[i]!.makeRotationY(yaw).setPosition(x, this.surface.sampleHeight(x, z), z),
    );
    this.pose();
  }

  private *figures(realm: number, close: boolean, deliveries: boolean[], builder: boolean) {
    const count = this.places.length;
    for (let i = 0; i < count; i++) yield villager(realm, i, close, i < this.resting && i % 2 === 0 ? "sit" : "walk");
    yield* this.pets.geometries(close);
    for (const [i, wheat] of deliveries.entries()) {
      yield handcart(count + i, realm, close);
      yield cargo(wheat);
    }
    if (builder) yield timberWorker(count + deliveries.length, realm, close);
  }

  private prepareNextFigure() {
    if (!this.preparing) return;
    const { figures, ready } = this.preparing;
    const part = figures.next();
    if (!part.done) ready.push(part.value);
    else {
      this.otherDetail = walkingGeometry(ready);
      this.preparing = undefined;
    }
  }

  private seats(village: WalkableVillage) {
    const seats: { x: number; z: number; yaw: number }[] = [];
    const street = Array.from(village.streets.values());
    const offStreet = ({ x, z }: { x: number; z: number }) =>
      village.allows({ x, z }, 0.06) &&
      seats.every((p) => Math.hypot(p.x - x, p.z - z) > 0.26) &&
      street.every((p) => Math.hypot(p.x - x, p.z - z) > p.halfWidth + FOOT_WIDTH / 2);
    for (const plot of this.traffic.gatherings) {
      const door = village.doorAt(latticeToWorld(plot.col, plot.row));
      const start = seats.length;
      for (let i = 0; i < 320 && seats.length < start + 2; i++) {
        const angle = i * 2.4,
          radius = 0.32 + 0.006 * i;
        const at = { x: door.x + Math.cos(angle) * radius, z: door.z - Math.sin(angle) * radius, yaw: 0 };
        if (offStreet(at)) seats.push(at);
      }
      if (seats.length < start + 2) seats.length = start;
      else {
        const a = seats[start]!,
          b = seats[start + 1]!;
        a.yaw = Math.atan2(b.x - a.x, b.z - a.z);
        b.yaw = a.yaw + Math.PI;
      }
    }
    return seats;
  }

  setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced) this.pets.step(0, true);
    this.pose();
  }

  step(seconds: number, pixelsPerUnit = 0) {
    if (!this.mesh) return;
    if (this.planning) {
      const start = performance.now(),
        count = this.traffic.walkers.length;
      do {
        const next = this.planning.next(this.reducedMotion);
        if (next.value === "arrival") break;
        if (next.done) {
          this.planning = undefined;
          break;
        }
      } while (this.traffic.walkers.length === count && performance.now() - start < 1);
      if (this.reducedMotion) this.pose();
    }
    this.prepareNextFigure();
    if (this.otherDetail && this.pets.detail(pixelsPerUnit)) {
      const current = this.mesh.geometry;
      this.mesh.geometry = this.otherDetail;
      this.otherDetail = current;
      if (this.reducedMotion) {
        this.pets.step(0, true);
        this.shadows?.update();
      }
    }
    if (this.reducedMotion) return;
    this.pets.step(seconds, false);
    this.time += seconds;
    this.traffic.step(seconds);
    this.advanceDelivery(seconds);
    this.poseDeliveries();
    this.pose();
  }

  private advanceDelivery(seconds: number) {
    const cart = this.carts[this.delivery];
    if (!cart) return;
    const path = cart.line;
    if (cart.wait > 0) {
      cart.wait -= seconds;
      if (cart.wait > 0) return;
      cart.loaded = !cart.loaded;
      cart.distance = 0;
      path.reverse();
      if (cart.loaded) this.delivery = (this.delivery + 1) % this.carts.length;
      return;
    }
    const speed = this.traffic.cartSpeed(path, cart.distance);
    cart.distance = advance(path, cart.distance, seconds * speed);
    if (cart.distance === path.length - 1) cart.wait = 1;
  }

  private poseDeliveries() {
    this.carts.forEach(({ wagon, goods, distance, loaded, line: path }) => {
      const { x, z, yaw } = along(path, distance);
      wagon.makeRotationY(yaw).setPosition(x, this.surface.sampleHeight(x, z), z);
      if (loaded) goods.copy(wagon);
      else goods.makeTranslation(0, -100, 0);
    });
  }

  private pose() {
    for (let i = 0; i < this.resting; i++) {
      const speaking = !this.reducedMotion && Math.sin(this.time * 2 + (i % 2) * Math.PI) > 0.3;
      this.strides[i] = speaking ? 0.35 * Math.sin(this.time * 9) : 0;
    }
    for (let i = this.resting; i < this.places.length; i++) this.places[i]!.makeTranslation(0, -100, 0);
    this.traffic.walkers.forEach((walker) => {
      const { line, distance, wait, slot } = walker;
      if (wait > 0 || distance === 0 || this.reducedMotion) walker.inside = false;
      if (walker.inside) return;
      const index = this.resting + slot;
      const { x, z, yaw } = along(line, distance);
      const y = this.surface.sampleHeight(x, z);
      const glance = wait > 0 && !this.reducedMotion ? Math.sin(this.time * 2 + index) * 0.6 : 0;
      this.places[index]!.makeRotationY(yaw + glance).setPosition(x, y, z);
      this.strides[index] = wait > 0 || this.reducedMotion ? 0 : Math.sin(this.time * 14 + index);
    });
    this.shadows?.update();
  }

  private releaseCast() {
    this.shadows?.mesh.dispose();
    this.shadows = undefined;
    release(this.mesh);
    this.otherDetail?.dispose();
    this.otherDetail = undefined;
    this.preparing?.ready.forEach((part) => part.dispose());
    this.preparing = undefined;
    this.mesh = undefined;
  }

  dispose() {
    this.pets.dispose();
    this.releaseCast();
    release(this.goods);
    this.goods = undefined;

    this.planning = undefined;
    this.carts = [];
    this.traffic.deliveries = [];
    this.traffic.walkers = [];
    this.traffic.gatherings = [];
    this.places = [];
    this.strides = [];
  }
}
