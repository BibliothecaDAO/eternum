import { getContactShadowResources } from "../utils/contact-shadow";
import { trianglesOf } from "../test-utils/triangles";
import { nonEmpty } from "@/testing/non-empty";
import { BUILDINGS_CENTER, BuildingType, PET_KINDS, petKindOf } from "@bibliothecadao/types";
import { InstancedMesh, Line3, Matrix4, Mesh, OrthographicCamera, Scene, Ray, Vector3 } from "three";
import { expect, it } from "vitest";
import { createHexceptionVillage, getLocalHexDisk } from "../scenes/hexception-terrain";
import { latticeToWorld } from "../utils/hex-lattice";
import { setWorldOrigin, worldOrigin } from "../world-origin";
import { FLAT_TERRAIN_SURFACE } from "./terrain-surface";
import { cornerKey, FOOT_WIDTH, VILLAGE_GATE_ROAD, type VillagePlot } from "./village-lanes";
import { along, VillageTraffic } from "./village-traffic";
import { VillageWalkers } from "./village-walkers";
import { DistantPets, petGeometry } from "../structures/freed-pet";
import { FENCE, paddocks, SHELTER, TROUGH } from "../structures/paddock";
import { onSide } from "../structures/plot-rim";
import { PET_RADIUS } from "./pasture-run";
import { PasturePets } from "./pasture-pets";

const identity = { realmId: 7 };
const castle = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

function town(radius: number) {
  const plots: VillagePlot[] = getLocalHexDisk(castle, radius)
    .slice(1)
    .map(({ col, row }) => ({
      col,
      row,
      category: BuildingType.Pasture,
      paused: false,
      producing: false,
      full: false,
      facing: 0,
      boost: 0,
      affinity: 0,
      pets: [],
    }));
  const village = createHexceptionVillage({
    castle,
    boardRadius: radius,
    built: plots,
    paved: [castle, ...plots],
    wild: [],
    paving: radius - 1,
  });
  return { village, plots };
}

it.each([
  [1, 6],
  [2, 12],
  [3, 18],
  [4, 24],
])("draws radius %i in one batch of %i figures and releases it", (radius, count) => {
  const { village, plots } = town(radius);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, { plots, ...identity, cart: false }, radius);
  people.step(1);
  people.update(village, { plots, ...identity, cart: false }, radius);
  expect(scene.children).toHaveLength(1);
  const mesh = scene.children[0] as Mesh;
  expect(mesh.geometry.index?.count).toBe(count * 44 * 3);
  expect(mesh.geometry.groups).toEqual([]);
  people.dispose();
  expect(scene.children).toEqual([]);
});

it("walks paved lanes between the gate, Castle and working doors, stops, then departs", () => {
  const before = worldOrigin();
  try {
    setWorldOrigin({ col: 2 ** 30, row: 2 ** 30 });
    const { village, plots } = town(3);
    const open = plots[0]!;
    const life = {
      ...identity,
      cart: false,
      plots: plots.map((plot, i) => ({ ...plot, paused: i % 2 === 1, full: i > 0 && i % 2 === 0 })),
    };
    const townLife = new VillageTraffic();
    Array.from(townLife.update(village, life, 3));
    const centre = latticeToWorld(castle.col, castle.row);
    const door = latticeToWorld(open.col, open.row);
    const stops = new Set<string>();
    const key = (x: number, z: number) => [x.toFixed(3), z.toFixed(3)].join(",");
    let departures = 0;
    for (let second = 0; second < 120; second++) {
      const waiting = townLife.walkers.filter((walker) => walker.wait > 0);
      townLife.step(1);
      for (const walker of waiting) if (walker.wait <= 0) departures++;
      for (const { path, wait, distance } of nonEmpty(townLife.walkers)) {
        if (wait <= 0) continue;
        expect(distance).toBe(path.length - 1);
        const broken = path.filter((corner, i) => i > 0 && !path[i - 1]!.links.includes(corner));
        expect(broken).toEqual([]);
        const { x, z } = path.at(-1)!;
        stops.add(key(x, z));
      }
    }
    expect(departures).toBeGreaterThan(townLife.walkers.length);
    expect(stops).toEqual(
      new Set([
        key(village.castleDoor.x, village.castleDoor.z),
        key(centre.x + village.gate.x, centre.z + village.gate.z),
        key(village.doorAt(door).x, village.doorAt(door).z),
      ]),
    );
  } finally {
    setWorldOrigin(before);
  }
});

it("keeps the distant gate in use when a second shop opens north of the Castle", () => {
  const plots = town(4)
    .plots.filter((p) => p.row === castle.row - 1 && [castle.col, castle.col - 1].includes(p.col))
    .map((p) => ({ ...p, category: BuildingType.ResourceLabor }));
  expect(plots).toHaveLength(2);
  const village = createHexceptionVillage({
    castle,
    boardRadius: 4,
    built: plots,
    paved: [castle, ...plots],
    wild: [],
    paving: 3,
  });
  const traffic = new VillageTraffic();
  Array.from(traffic.update(village, { plots, ...identity, cart: false }, 4));
  const visited = new Set();
  for (let i = 0; i < 600; i++) {
    traffic.step(0.1);
    for (const walker of traffic.walkers) if (walker.wait > 0) visited.add(walker.path.at(-1));
  }
  expect(visited).toEqual(
    new Set([village.gateDoor, village.castleDoor, ...plots.map((p) => village.doorAt(latticeToWorld(p.col, p.row)))]),
  );
});

it("keeps the first departures when the supply cart arrives during planning", () => {
  const { village, plots } = town(3);
  const traffic = new VillageTraffic();
  const life = { ...identity, plots, cart: false };
  const plan = traffic.update(village, life, 3);
  while (traffic.walkers.length < 6 && !plan.next().done) traffic.step(0.01);
  expect(traffic.walkers).toHaveLength(6);
  const first = traffic.walkers.slice();
  const next = traffic.update(village, { ...life, cart: true }, 3);
  next.next();
  expect(traffic.walkers).toEqual(first);
  Array.from(next);
  expect(traffic.walkers).toHaveLength(18);
  for (const walker of nonEmpty(first)) expect(traffic.walkers[walker.slot]).toBe(walker);
});

it("keeps each walker on the same step when the board refreshes", () => {
  const { village, plots } = town(3);
  const traffic = new VillageTraffic();
  Array.from(traffic.update(village, { plots, ...identity, cart: false }, 3));
  traffic.step(0.5);
  const progress = () =>
    traffic.walkers
      .slice()
      .sort((a, b) => a.slot - b.slot)
      .map(({ distance, path }) => ({ distance, path: path.map(({ x, z }) => [x, z]) }));
  const before = progress();
  Array.from(traffic.update(town(3).village, { plots, ...identity, cart: true }, 3));
  expect(progress()).toEqual(before);
  const closed = village.doorAt(latticeToWorld(plots[0]!.col, plots[0]!.row));
  const continuing = before.filter(({ path }) =>
    [path[0]!, path.at(-1)!].every(([x, z]) => x !== closed.x || z !== closed.z),
  );
  Array.from(
    traffic.update(
      village,
      { plots: plots.map((plot, i) => ({ ...plot, full: i === 0 })), ...identity, cart: true },
      3,
    ),
  );
  const after = progress();
  expect(after.length).toBe(before.length);
  for (const trip of nonEmpty(continuing)) expect(after[before.indexOf(trip)]).toEqual(trip);
});

it.each([true, false])("finishes a street before switching trips when a store changes to full %s", (full) => {
  const { village, plots } = town(3);
  const people = new VillageWalkers(new Scene(), FLAT_TERRAIN_SURFACE);
  const life = { ...identity, plots, cart: false };
  const closed = { ...life, plots: plots.map((p, i) => ({ ...p, full: i === 0 })) };
  people.update(village, full ? life : closed, 3);
  for (let i = 0; i < 300; i++) people.step(0.1);
  const moving = people["traffic"].walkers.filter((w) => !w.inside && !w.wait);
  const before = moving.map((w) => people["places"][w.slot]!.clone());
  people.update(village, full ? closed : life, 3);
  for (const [i, w] of nonEmpty([...moving.entries()])) expect(people["places"][w.slot]).toEqual(before[i]);
  for (let i = 0; i < 300; i++) people.step(0.1);
  expect(people["planning"]).toBeUndefined();
  people.dispose();
});

it("draws more visits to a boosted plot without changing a walker's speed", () => {
  const { village, plots } = town(3);
  const plot = plots[0]!;
  const door = latticeToWorld(plot.col, plot.row);
  const traffic = new VillageTraffic();
  function visits(boost: number) {
    const life = { plots: [{ ...plot, boost }], ...identity, cart: false };
    traffic.update(village, life, 3).next();
    Array.from(traffic.update(village, { ...life, cart: true }, 3));
    let speed = 0;
    for (let frame = 0; frame < 100; frame++) {
      const feet = traffic.walkers.map((w) => along(w.line, w.distance));
      traffic.step(0.01);
      traffic.walkers.forEach((w, i) => {
        const now = along(w.line, w.distance);
        const before = feet[i]!;
        if (now.yaw === before.yaw) speed = Math.max(speed, Math.hypot(now.x - before.x, now.z - before.z) / 0.01);
      });
    }
    let count = 0;
    for (let second = 0; second < 1000; second++) {
      const moving = traffic.walkers.filter((walker) => walker.wait <= 0);
      traffic.step(1);
      for (const { path, wait } of moving) {
        if (wait > 0 && path.at(-1) === village.doorAt(door)) count++;
      }
    }
    return { count, speed };
  }
  const ordinary = visits(0);
  const boosted = visits(7500);
  expect(ordinary.speed).toBeCloseTo(0.55);
  expect(boosted.speed).toBeCloseTo(ordinary.speed);
  expect(boosted.count).toBeGreaterThan(ordinary.count);
  expect(visits(0).count).toBeLessThan(boosted.count);
});

it.each([1, 2, 3, 4])(
  "parks the waiting cart in the right lane clear of the opening desktop view at radius %i",
  (radius) => {
    const { village, plots } = town(radius);
    const scene = new Scene();
    const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
    people.update(village, { plots, ...identity, cart: true }, radius);
    const { geometry } = scene.getObjectByName("Waiting goods") as Mesh;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const { x, z } = village.gateDoor;
    const { halfWidth } = VILLAGE_GATE_ROAD;
    expect(min.x).toBeGreaterThan(x);
    expect(max.x).toBeLessThan(x + halfWidth);
    expect(min.z).toBeGreaterThan(z + 3 * halfWidth);
    expect(max.z).toBeLessThan(z + 5 * halfWidth);
    people.dispose();
  },
);

it("combines crates and a waiting cart in one extra draw only while they are present", () => {
  const { village, plots } = town(4);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const full = plots.map((plot, i) => ({ ...plot, full: i < 3 }));
  people.update(village, { plots: full, ...identity, cart: true }, 4);
  expect(scene.children).toHaveLength(2);
  const goods = scene.getObjectByName("Waiting goods") as Mesh;
  expect(goods.geometry.index?.count).toBe(396 * 3);
  expect(goods.geometry.groups).toEqual([]);
  people.update(village, { plots: full, ...identity, cart: false }, 4);
  const crates = (scene.getObjectByName("Waiting goods") as Mesh).geometry.getAttribute("position");

  for (const i of nonEmpty(Array.from({ length: crates.count }, (_, i) => i)))
    expect(village.allows({ x: crates.getX(i), z: crates.getZ(i) })).toBe(false);
  people.update(village, { plots, ...identity, cart: false }, 4);
  expect(scene.children).toHaveLength(1);
  expect(scene.getObjectByName("Waiting goods")).toBeUndefined();
  people.dispose();
});

it("seats company at a liked place and leaves an unpopular place empty within the same population", () => {
  const { village, plots } = town(3);
  const traffic = new VillageTraffic();
  const liked = { ...plots[0]!, affinity: 2 };
  const disliked = { ...plots[1]!, affinity: -1 };
  const life = { plots: [liked, disliked, ...plots.slice(2)], ...identity, cart: false };
  Array.from(traffic.update(village, life, 3));
  expect(traffic.gatherings).toEqual([liked]);
  expect(traffic.walkers).toHaveLength(16);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, life, 3);
  expect(scene.children).toHaveLength(1);
  expect((scene.children[0] as Mesh).geometry.index?.count).toBe(18 * 44 * 3);
  people.dispose();
});

it("keeps all occupied Pastures in one batch and removes it when empty", () => {
  const { village, plots } = town(2);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const occupied = plots.slice(0, 4).map((plot, i) => ({
    ...plot,
    pets: Array.from({ length: 4 }, (_, j) => {
      const kind = 4 * i + j + 1;
      return { id: BigInt(kind), kind, looks: 0x80808080n };
    }),
  }));
  const life = { plots: occupied, ...identity, cart: false };
  const batch = () => scene.getObjectByName("Townsfolk") as Mesh;
  const indices = () => new Set(batch().geometry.getAttribute("walker").array);
  people.update(village, { ...life, plots: plots.slice(0, 4) }, 2);
  const walkers = indices();
  expect(walkers.size).toBeGreaterThan(0);
  people.update(village, life, 2);
  const pets = batch();
  expect(scene.children).toHaveLength(1);
  expect(people.pets.poses).toHaveLength(16);
  expect(indices()).toEqual(new Set([...walkers, ...Array.from({ length: 16 }, (_, i) => walkers.size + i)]));
  expect(pets.geometry.groups).toEqual([]);
  people.step(0.3);
  people.update(village, life, 2);
  expect(batch()).toBe(pets);
  people.update(village, { plots, ...identity, cart: false }, 2);
  expect(indices().size).toBe(12);
  people.dispose();
  expect(scene.children).toEqual([]);
});

it("starts a visit at each open landmark and lets people leave after looking around", () => {
  const { village, plots } = town(3);
  const stops = [BuildingType.Pond, BuildingType.Garden, BuildingType.ResourceWheat];
  const traffic = new VillageTraffic();
  Array.from(
    traffic.update(
      village,
      { plots: plots.map((plot, i) => ({ ...plot, category: stops[i] ?? plot.category })), ...identity, cart: false },
      3,
    ),
  );
  const visiting = traffic.walkers.slice(0, stops.length).filter(({ wait }) => wait > 0);
  expect(visiting).toHaveLength(stops.length);
  for (const [index, walker] of nonEmpty([...visiting.entries()])) {
    const door = latticeToWorld(plots[index]!.col, plots[index]!.row);
    expect(walker.path.at(-1)?.x).toBeCloseTo(door.x);
    expect(walker.path.at(-1)).toBe(village.doorAt(door));
  }
  traffic.step(2);
  expect(nonEmpty(visiting).every((walker) => walker.wait > 0)).toBe(true);
  const doors = visiting.map(({ path }) => path.at(-1));
  traffic.step(5);
  expect(visiting.map(({ path }) => path[0])).toEqual(doors);
});

it("lets pets cross the whole paddock without crossing its rail or each other", () => {
  const { village, plots } = town(3);
  const home = plots.find((p) => p.row === castle.row + 1)!;
  const joined = plots
    .filter((p) => p.row === home.row)
    .sort((a, b) => a.col - b.col)
    .slice(0, 3)
    .map((plot, i) => ({
      ...plot,
      pets: Array.from({ length: 4 }, (_, j) => ({ id: BigInt(i * 4 + j + 1), kind: i * 4 + j + 1, looks: 0n })),
    }));
  const pasture = new PasturePets(FLAT_TERRAIN_SURFACE);
  pasture.update({ plots: joined, ...identity, cart: false }, village, false);
  const positions = () => pasture.poses.map((pose) => new Vector3().setFromMatrixPosition(pose));
  const first = positions();
  expect(first).toHaveLength(12);
  const ray = new Ray(first[0]!.clone().setY(2), new Vector3(0, -1, 0));
  expect(pasture.poke(ray)).toBe(true);
  pasture.step(0.2, false);
  expect(positions()[0]!.y).toBeGreaterThan(0.1);
  const centres = joined.map((p) => latticeToWorld(p.col, p.row));
  const changed = new Set<number>();
  const run = paddocks(joined, village)[0]!;
  const ends = [0, 3].map((edge) => {
    const rails = run.rails
      .filter(({ side }) => side.edge === edge)
      .map(({ a, dx, dz }) => new Line3(new Vector3(a.x, 0, a.z), new Vector3(a.x + dx, 0, a.z + dz)));
    const face = onSide(run.trough, TROUGH - 0.09);
    const target = run.trough.edge === edge ? new Vector3(face.x, 0, face.z) : undefined;
    return { rails, target, nearest: Infinity };
  });
  const closest = new Vector3();
  let min = Infinity,
    along = 0,
    far = 0;
  for (let i = 0; i < 1200; i++) {
    pasture.step(0.05, false);
    const points = positions();
    for (const [index, p] of points.entries()) {
      const x = Math.max(0, centres[0]!.x - p.x, p.x - centres[2]!.x);
      const z = Math.abs(p.z - centres[0]!.z);
      p.y = 0;
      for (const end of ends) {
        if (end.target) end.nearest = Math.min(end.nearest, p.distanceTo(end.target));
        else
          for (const rail of end.rails)
            end.nearest = Math.min(end.nearest, rail.closestPointToPoint(p, true, closest).distanceTo(p) - 0.04);
      }
      along = Math.max(along, z);
      far = Math.max(far, Math.hypot(x, z));
      if (Math.abs(p.x - first[index]!.x) > 1.2) changed.add(index);
      for (let j = 0; j < index; j++) min = Math.min(min, Math.hypot(p.x - points[j]!.x, p.z - points[j]!.z));
    }
  }
  expect(min).toBeGreaterThanOrEqual(0.35);
  expect(far).toBeLessThan(0.51);
  for (const end of nonEmpty(ends)) {
    expect(end.nearest).toBeGreaterThanOrEqual(PET_RADIUS - 0.001);
    expect(end.nearest).toBeLessThan(PET_RADIUS + 0.05);
  }
  expect(along).toBeGreaterThan(0.38);
  expect(changed.size).toBeGreaterThan(0);
  pasture.step(0, true);
  const still = positions();
  pasture.step(10, true);
  expect(positions()).toEqual(still);
  pasture.dispose();
});

it("presents every current pet together on the first frame even if the last one changed during flight", async () => {
  const { village, plots } = town(2);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const pets = Array.from({ length: 36 }, (_, i) => ({
    id: BigInt(i + 1),
    kind: petKindOf(PET_KINDS[i % PET_KINDS.length]!),
    looks: BigInt(i),
  }));
  const life = () => ({
    ...identity,
    cart: false,
    plots: plots.map((plot, i) => ({ ...plot, pets: pets.slice(i * 4, i * 4 + 4) })),
  });
  const preparing = people.pets.prepare(life());
  pets[35] = { ...pets[35]!, looks: 0xffffffffn };
  await preparing;
  people.update(village, life(), 2);
  const batch = scene.getObjectByName("Townsfolk") as Mesh;
  const slots = batch.geometry.getAttribute("walker");
  const petStart = people["places"].length;
  const counts = Array<number>(36).fill(0);
  for (const index of batch.geometry.index!.array) {
    const slot = slots.getX(index) - petStart;
    if (slot >= 0) counts[slot] = counts[slot]! + 1;
  }
  expect(people.pets.poses).toHaveLength(36);
  expect(counts).toEqual(
    pets.map((pet) => {
      const model = petGeometry(pet, true);
      const count = model.index!.count;
      model.dispose();
      return count;
    }),
  );
  people.dispose();
});

it("shares distant bodies without changing an individual coat, crest, markings or size", () => {
  const bodies = new DistantPets();
  for (const kind of nonEmpty(PET_KINDS)) {
    for (const looks of [0n, 0x00ff00ffn, 0xffff80ffn, 0xff008000n, 0xffffffffn]) {
      const pet = { id: 1n, kind: petKindOf(kind), looks };
      const expected = petGeometry(pet, true);
      const copy = bodies.copy(pet);
      expect(copy.index!.array).toEqual(expected.index!.array);
      for (const attribute of ["position", "color", "normal", "uv"]) {
        const original = expected.getAttribute(attribute).array;
        const actual = copy.getAttribute(attribute).array;
        expect(actual.length).toBe(original.length);
        expect(nonEmpty(actual).every((value, i) => Math.abs(value - original[i]!) < 0.000001)).toBe(true);
      }
      copy.dispose();
      expected.dispose();
    }
  }
  bodies.dispose();
});

it("keeps the four widest pets clear of each other, the rails, shelter and trough at both zoom levels", () => {
  const { village, plots } = town(2);
  const widest = PET_KINDS.map((look, i) => {
    const pet = { id: BigInt(i + 1), kind: petKindOf(look), looks: 0xffffffffffffffffn };
    const shape = petGeometry(pet, false);
    shape.computeBoundingBox();
    const width = shape.boundingBox!.getSize(new Vector3()).x;
    shape.dispose();
    return { pet, width };
  })
    .sort((a, b) => b.width - a.width)
    .slice(0, 4);
  const home = { ...plots[0]!, pets: widest.map(({ pet }) => pet) };
  const run = paddocks([home], village)[0]!;
  const pasture = new PasturePets(FLAT_TERRAIN_SURFACE);
  pasture.update({ ...identity, plots: [home], cart: false }, village, false);
  const point = new Vector3();
  for (const zoom of [0, 220]) {
    pasture.detail(zoom);
    const shapes = [...pasture.geometries()];
    expect(shapes).toHaveLength(4);
    let clearance = Infinity;
    for (let frame = 0; frame < 100; frame++) {
      const centres = pasture.poses.map((m) => new Vector3().setFromMatrixPosition(m));
      const radii = shapes.map((shape, i) => {
        const positions = shape.getAttribute("position");
        const centre = centres[i]!;
        let squared = 0;
        for (let v = 0; v < positions.count; v++) {
          point.fromBufferAttribute(positions, v).applyMatrix4(pasture.poses[i]!);
          squared = Math.max(squared, (point.x - centre.x) ** 2 + (point.z - centre.z) ** 2);
        }
        return Math.sqrt(squared);
      });
      for (const [i, p] of centres.entries()) {
        for (let j = 0; j < i; j++) {
          const q = centres[j]!;
          clearance = Math.min(clearance, Math.hypot(p.x - q.x, p.z - q.z) - radii[i]! - radii[j]!);
        }
        for (const side of run.sides) {
          const { at, centre } = side;
          const limit = side === run.shed ? SHELTER - 0.22 : side === run.trough ? TROUGH - 0.085 : FENCE - 0.038;
          const projection = ((at.x - centre.x) * (p.x - centre.x) + (at.z - centre.z) * (p.z - centre.z)) / FENCE;
          clearance = Math.min(clearance, limit - projection - radii[i]!);
        }
      }
      pasture.step(0.2, false);
    }
    expect(clearance).toBeGreaterThan(0);
    shapes.forEach((shape) => shape.dispose());
  }
  pasture.dispose();
});

it("picks the waiting pet by its visible pose and walks it home only after its row moves", () => {
  const { village, plots } = town(2);
  const position = new Vector3();
  const pasture = new PasturePets({
    ...FLAT_TERRAIN_SURFACE,
    sampleHeight(x, z) {
      position.set(x, 0, z);
      return 0;
    },
  });
  const waiting = { id: 81n, kind: 12, looks: 0n };
  const home = { ...plots.at(-1)!, category: BuildingType.Pasture, pets: [waiting] };
  const centre = latticeToWorld(home.col, home.row);
  const porch = { ...identity, waiting, plots: [], cart: false };
  pasture.update(porch, village, false);
  pasture.step(4, false);
  const first = position.clone();
  const ray = new Ray(first.clone().setY(2), new Vector3(0, -1, 0));
  expect(pasture.underPointer(ray)).toBe(waiting.id);
  expect(pasture.underPointer(new Ray(first.clone().setY(2), new Vector3(0, 1, 0)))).toBeUndefined();
  pasture.approach(true);
  pasture.refused(home);
  pasture.step(1, false);
  expect(position).toEqual(first);
  pasture.update({ ...identity, plots: [home], cart: false }, village, false);
  expect(pasture.underPointer(ray)).toBeUndefined();
  expect(position).toEqual(first);
  pasture.step(0.1, false);
  const door = new Vector3(village.castleDoor.x, 0, village.castleDoor.z);
  const towards = door.clone().sub(first);
  const moved = position.clone().sub(first);
  expect(moved.length()).toBeGreaterThan(0);
  expect(moved.length()).toBeLessThan(towards.length());
  expect(moved.normalize().dot(towards.normalize())).toBeCloseTo(1);
  pasture.step(3, true);
  expect(Math.hypot(position.x - centre.x, position.z - centre.z)).toBeCloseTo(0.44);
  pasture.dispose();
});

function openShops() {
  const { plots } = town(2);
  const shops = [
    [-2, 0],
    [0, -2],
    [1, -2],
    [1, 0],
  ].map(([x, z], i) => ({
    ...plots[0]!,
    col: castle.col + x!,
    row: castle.row + z!,
    category: BuildingType.ResourceWheat,
    producing: i !== 2,
    paused: i === 1,
  }));
  const village = createHexceptionVillage({
    castle,
    boardRadius: 3,
    built: shops,
    paved: [castle],
    wild: [],
    paving: 1,
  });
  return { village, shops, plots };
}

it("sends a delivery from the active producer sharing a stop with a liked neighbour", () => {
  const { village, shops } = openShops();
  const producing = shops[0]!;
  const liked = { ...shops[2]!, affinity: 2 };
  const door = village.doorAt(latticeToWorld(producing.col, producing.row));
  const traffic = new VillageTraffic();
  for (const plots of nonEmpty([
    [liked, producing],
    [producing, liked],
  ])) {
    Array.from(traffic.update({ ...village, doorAt: () => door }, { ...identity, plots, cart: false }, 2));
    expect(traffic.gatherings).toEqual([liked]);
    expect(traffic.deliveries.map(({ path, wheat }) => [path[0] === door, wheat])).toEqual([[true, true]]);
  }
});

it("delivers from working doors to the Castle with a worker, two carts and their loads in the same draw", () => {
  const { village, shops, plots } = openShops();
  const life = { ...identity, plots: shops, cart: false };
  const traffic = new VillageTraffic();
  Array.from(traffic.update(village, life, 2));
  const starts = traffic.deliveries.map(({ path }) => path[0]);
  for (const [index, plot] of nonEmpty([...[shops[0]!, shops[3]!].entries()])) {
    const at = latticeToWorld(plot.col, plot.row);
    expect(starts[index]?.x).toBeCloseTo(at.x);
    expect(starts[index]?.z).toBeCloseTo(at.z + 1.2);
    expect(traffic.deliveries[index]?.path.at(-1)).toBe(village.castleDoor);
  }
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, life, 2, plots[5]);
  people.step(4);
  expect(scene.children).toHaveLength(1);
  const count = () => new Set((scene.children[0] as Mesh).geometry.getAttribute("walker").array).size;
  const capacity = people["places"].length;
  expect(capacity).toBeGreaterThanOrEqual(traffic.walkers.length);
  expect(count()).toBe(capacity + 5);
  people.update(village, life, 2);
  expect(count()).toBe(capacity + 4);
  people.dispose();
});

it("passes on the right in both directions on the gate road", () => {
  const village = createHexceptionVillage({ castle, boardRadius: 3, built: [], paved: [castle], wild: [], paving: 2 });
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, { plots: [], ...identity, cart: false }, 3);
  const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
  const pose = new Matrix4();
  const centre = village.castleDoor.x;
  const walkers = Array.from({ length: shadows.count }, (_, i) => i);
  let passes = 0;
  for (let frame = 0; frame < 600; frame++) {
    people.step(0.05);
    const south: number[] = [],
      north: number[] = [];
    for (const j of nonEmpty(walkers)) {
      shadows.getMatrixAt(j, pose);
      const x = pose.elements[12],
        z = pose.elements[14];
      if (z < village.castleDoor.z + 1 || z > village.gateDoor.z - 1) continue;
      const direction = Math.sign(pose.elements[10]);
      const side = (x - centre) * direction;
      expect(side).toBeGreaterThan(FOOT_WIDTH / 2 - 0.001);
      expect(side + FOOT_WIDTH / 2).toBeLessThanOrEqual(VILLAGE_GATE_ROAD.halfWidth + 0.001);
      (direction > 0 ? south : north).push(z);
    }
    if (south.some((z) => north.some((q) => Math.abs(z - q) < 0.03))) passes++;
  }
  expect(passes).toBeGreaterThan(0);
  people.dispose();
});

it("crosses a packed town without cutting through a wall or jumping at a turn", () => {
  const { village, plots } = town(3);
  const feet: { x: number; z: number }[] = [];
  const people = new VillageWalkers(new Scene(), {
    ...FLAT_TERRAIN_SURFACE,
    sampleHeight(x, z) {
      feet.push({ x, z });
      return 0;
    },
  });
  people.update(village, { plots, ...identity, cart: false }, 3);
  for (let i = 0; i < 300; i++) people.step(0.1);
  feet.length = 0;
  people.step(0);
  let largest = 0;
  let previous = feet.splice(0);
  const first = previous;
  for (let i = 0; i < 400; i++) {
    people.step(0.05);
    for (const [j, p] of feet.entries()) {
      if (!village.allows(p)) throw new Error(JSON.stringify(p));
      const q = previous[j]!;
      largest = Math.max(largest, Math.hypot(p.x - q.x, p.z - q.z));
    }
    previous = feet.splice(0);
  }
  expect(previous).toHaveLength(18);
  expect(largest).toBeLessThan(0.05);
  expect(previous.filter((p, i) => Math.hypot(p.x - first[i]!.x, p.z - first[i]!.z) > 0.5).length).toBeGreaterThan(9);
  people.dispose();
});

it.each([4, 18])("swaps %i pet portraits in the same batch, including in reduced motion", (count) => {
  const { village, plots } = town(3);
  const scene = new Scene();
  const villagers = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const animals = Array.from({ length: count }, (_, i) => ({
    id: BigInt(i + 1),
    kind: (i % 16) + 1,
    looks: 0x80808080n,
  }));
  const occupied = plots.map((plot, i) => ({
    ...plot,
    category: BuildingType.Pasture,
    pets: animals.slice(4 * i, 4 * i + 4),
  }));
  expect(occupied.flatMap((plot) => plot.pets)).toEqual(animals);
  villagers.update(village, { plots: occupied, ...identity, cart: false }, 3);
  const batch = scene.getObjectByName("Townsfolk") as Mesh;
  const material = batch.material;
  const distant = batch.geometry;
  villagers.setReducedMotion(true);
  villagers.step(0, 99);
  expect(batch.geometry).toBe(distant);
  villagers.step(0, 100);
  expect(batch.geometry).toBe(distant);
  for (let i = 0; i < 40; i++) villagers.step(0, 100);
  const near = batch.geometry;
  expect(near.index!.count).toBeGreaterThan(distant.index!.count);
  expect(batch.material).toBe(material);
  expect(scene.children).toEqual([batch]);
  villagers.step(0, 75);
  expect(batch.geometry).toBe(distant);
  villagers.step(0, 200);
  expect(batch.geometry).toBe(near);
  villagers.dispose();
  expect(scene.children).toEqual([]);
});

it("shares one pair of seats across a joined paddock and keeps passers moving past the gate", () => {
  const { plots } = town(2);
  const wild = plots.filter((p) => p.row === castle.row + 2).map((plot, i) => ({ ...plot, affinity: i === 1 ? 2 : 0 }));
  const village = createHexceptionVillage({ castle, boardRadius: 2, built: [], paved: [castle], wild, paving: 1 });
  const crowd = new VillageTraffic();
  const life = { plots: wild, ...identity, cart: false };
  Array.from(crowd.update(village, life, 2));
  expect(crowd.gatherings).toHaveLength(1);
  const gate = village.doorAt(latticeToWorld(wild[0]!.col, wild[0]!.row));
  expect(nonEmpty(wild).every((plot) => village.doorAt(latticeToWorld(plot.col, plot.row)) === gate)).toBe(true);
  const distances: number[] = [];
  const people = new VillageWalkers(new Scene(), {
    ...FLAT_TERRAIN_SURFACE,
    sampleHeight(x, z) {
      distances.push(Math.hypot(x - gate.x, z - gate.z));
      return 0;
    },
  });
  people.update(village, life, 2);
  for (let i = 0; i < 300; i++) people.step(0.1);
  distances.length = 2;
  people.step(0);
  expect(distances).toHaveLength(2 + crowd.walkers.length);
  const visitors = () =>
    distances.filter((distance, j) => distance < 0.45 && (j < 2 || people["traffic"].walkers[j - 2]!.wait > 0)).length;
  let most = visitors();
  const arrived = new Set<number>(),
    departed = new Set<number>();
  for (let i = 0; i < 400; i++) {
    distances.length = 2;
    people.step(0.05);
    distances.forEach((distance, j) => {
      if (j < 2) return;
      if (distance < 0.32) arrived.add(j);
      if (distance > 0.6 && arrived.has(j)) departed.add(j);
    });
    most = Math.max(most, visitors());
  }
  expect(distances).toHaveLength(2 + crowd.walkers.length);
  expect(departed.size).toBeGreaterThan(0);
  expect(most).toBeLessThanOrEqual(3);
  people.dispose();
});

it("leaves room for each wagon and puller all the way to the Castle", () => {
  const { village, shops } = openShops();
  const feet: { x: number; z: number }[] = [];
  const people = new VillageWalkers(new Scene(), {
    ...FLAT_TERRAIN_SURFACE,
    sampleHeight(x, z) {
      feet.push({ x, z });
      return 0;
    },
  });
  people.update(village, { plots: shops, ...identity, cart: false }, 2);
  for (let frame = 0; frame < 1000 && people["planning"]; frame++) people.step(0);
  if (people["planning"]) throw new Error("Unfinished village departures");
  feet.length = 0;
  people.step(0);
  const arrived = new Set<number>();
  let closest = Infinity;
  for (let i = 0; i < 1200; i++) {
    const carts = feet.splice(0, 2);
    for (const [j, cart] of carts.entries()) {
      for (const p of nonEmpty(feet)) closest = Math.min(closest, Math.hypot(p.x - cart.x, p.z - cart.z));
      if (Math.hypot(cart.x - village.castleDoor.x, cart.z - village.castleDoor.z) < FOOT_WIDTH + 0.001) arrived.add(j);
    }
    feet.length = 0;
    people.step(0.05);
  }
  expect(closest).toBeGreaterThanOrEqual(VILLAGE_GATE_ROAD.halfWidth - FOOT_WIDTH / 2 - 0.01);
  expect(arrived).toEqual(new Set([0, 1]));
  people.dispose();
});

it("submits only the figures on screen when panning and changing detail with motion off", () => {
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const free = { col: castle.col + 3, row: castle.row };
  const pasture = {
    ...town(3).plots[0]!,
    col: castle.col - 3,
    row: castle.row,
    pets: [{ id: 1n, kind: petKindOf(PET_KINDS[0]!), looks: 0n }],
  };
  const village = createHexceptionVillage({
    castle,
    boardRadius: 3,
    built: [pasture],
    paved: [castle],
    wild: [pasture],
    paving: 2,
  });
  people.setReducedMotion(true);
  people.update(village, { plots: [pasture], ...identity, cart: false }, 3, free);
  const mesh = scene.getObjectByName("Townsfolk") as Mesh;
  const camera = new OrthographicCamera(-0.4, 0.4, 0.4, -0.4, 0.1, 10);
  camera.rotation.x = -Math.PI / 2;
  for (const zoom of [0, 150]) {
    for (let i = 0; i < 30; i++) people.step(0, zoom);
    const geometry = mesh.geometry;
    const index = geometry.index!;
    const slots = geometry.getAttribute("walker");
    const all = Array.from(index.array);
    const builder = slots.getX(slots.count - 1);
    const view = (col: number) => {
      const { x, z } = latticeToWorld(col, castle.row);
      camera.position.set(x, 5, z);
      camera.updateMatrixWorld();
      mesh.onBeforeRender(null!, scene, camera, geometry, mesh.material as never, null!);
      return Array.from(index.array.subarray(0, geometry.drawRange.count));
    };
    const worker = all.filter((vertex) => slots.getX(vertex) === builder);
    const pet = all.filter((vertex) => slots.getX(vertex) === builder - 1);
    expect(worker.length).toBeGreaterThan(0);
    expect(pet.length).toBeGreaterThan(0);
    expect(view(free.col)).toEqual(worker);
    const version = index.version;
    expect(view(free.col)).toEqual(worker);
    expect(index.version).toBe(version);
    expect(view(pasture.col)).toEqual(pet);
    expect(view(free.col + 3)).toEqual([]);
    expect(view(free.col)).toEqual(worker);
  }
  people.dispose();
});

it("keeps every wing, tool and load until the last vertex is a full stride beyond the screen", () => {
  const { shops, plots } = openShops();
  const pets = PET_KINDS.map((kind, i) => ({ id: BigInt(i + 1), kind: petKindOf(kind), looks: 0xffffffffffffffffn }));
  const wild = [-1, 0, 1, 2].map((dx, i) => ({
    ...plots[0]!,
    col: castle.col + dx,
    row: castle.row + 2,
    pets: pets.slice(i * 4, i * 4 + 4),
  }));
  const village = createHexceptionVillage({ castle, boardRadius: 3, built: shops, paved: [castle], wild, paving: 2 });
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, { plots: [...shops, ...wild], ...identity, cart: false }, 3);
  const mesh = scene.getObjectByName("Townsfolk") as Mesh;
  const poses = [
    ...people["places"],
    ...people.pets.poses,
    ...people["carts"].flatMap(({ wagon, goods }) => [wagon, goods]),
  ];
  expect(people.pets.poses).toHaveLength(pets.length);
  expect(people["carts"].length).toBeGreaterThan(0);
  const camera = new OrthographicCamera(0, 1, 40, -40, 0.1, 10);
  camera.position.y = 5;
  const vertex = new Vector3();
  for (const zoom of [0, 150]) {
    for (let i = 0; i <= poses.length; i++) people.step(0.05, zoom);
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute("position");
    const slots = geometry.getAttribute("walker");
    const indices = geometry.index!.array;
    for (let turn = 0; turn < 6; turn++) {
      camera.rotation.set(-Math.PI / 2, (turn * Math.PI) / 3, 0, "YXZ");
      camera.updateMatrixWorld();
      const last = poses.map(() => -Infinity);
      for (let i = 0; i < positions.count; i++) {
        const slot = slots.getX(i);
        vertex.fromBufferAttribute(positions, i).applyMatrix4(poses[slot]!).applyMatrix4(camera.matrixWorldInverse);
        last[slot] = Math.max(last[slot]!, vertex.x);
      }
      const visible = [...last.entries()].filter(([slot]) => poses[slot]!.elements[13] >= 0);
      for (const [slot, x] of nonEmpty(visible)) {
        camera.left = x + 0.04;
        camera.right = camera.left + 1;
        camera.updateProjectionMatrix();
        mesh.onBeforeRender(null!, scene, camera, geometry, mesh.material as never, null!);
        expect(indices.subarray(0, geometry.drawRange.count).some((i) => slots.getX(i) === slot)).toBe(true);
      }
    }
  }
  people.dispose();
});

it("keeps the same neighbours in one cached draw at both zooms in a Realm without pets", () => {
  const scene = new Scene();
  const locals = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const { village, plots } = town(2);
  locals.update(village, { plots, ...identity, cart: false }, 2);
  const group = scene.getObjectByName("Townsfolk") as Mesh;
  const distant = group.geometry;
  expect(trianglesOf(distant)).toBe(528);
  for (let i = 0; i < 12; i++) locals.step(0, 100);
  expect(group.geometry).toBe(distant);
  locals.step(0, 100);
  const close = group.geometry;
  const residents = new Set(close.getAttribute("walker").array);
  expect([...residents]).toEqual(Array.from({ length: 12 }, (_, i) => i));
  expect(trianglesOf(close)).toBeGreaterThan(trianglesOf(distant));
  expect(trianglesOf(close)).toBeLessThan(12 * 1500);
  expect(group.geometry.groups).toEqual([]);
  expect(scene.children).toEqual([group]);
  locals.step(0, 75);
  expect(group.geometry).toBe(distant);
  locals.step(0, 150);
  expect(group.geometry).toBe(close);
  locals.dispose();
});

it("grounds the townspeople, pasture and waiting pets in a single shared contact shadow batch", () => {
  const { village, plots } = town(2);
  const scene = new Scene();
  const locals = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const pet = { id: 1n, kind: 1, looks: 0x80808080n };
  const occupied = { ...plots[0]!, category: BuildingType.Pasture, pets: [pet] };
  locals.update(
    village,
    { plots: [occupied, ...plots.slice(1)], ...identity, waiting: { ...pet, id: 2n }, cart: false },
    2,
  );
  locals.step(0.3);
  const batch = scene.getObjectByName("Townsfolk") as Mesh;
  const shadows = batch.children[0] as InstancedMesh;
  expect(batch.children).toHaveLength(1);
  expect(shadows.material).toMatchObject({ name: "army-foot-marks" });
  expect(shadows.instanceColor?.array).toEqual(new Float32Array(14 * 3));
  expect(shadows.geometry).toBe(getContactShadowResources().geometry);
  expect(shadows.count).toBe(14);
  const stamp = new Matrix4();
  for (let i = 0; i < 2; i++) {
    shadows.getMatrixAt(12 + i, stamp);
    const position = new Vector3().setFromMatrixPosition(locals.pets.poses[i]!);
    expect(stamp.elements[12]).toBeCloseTo(position.x);
    expect(stamp.elements[14]).toBeCloseTo(position.z);
    expect(stamp.elements[13]).toBeCloseTo(0.016);
  }
  locals.dispose();
});

it("keeps the whole Castle greeting clear of walkers and deliveries", () => {
  const { village, shops } = openShops();
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const waiting = { id: 81n, kind: 12, looks: 0n };
  people.update(village, { plots: shops, ...identity, waiting, cart: false }, 3);
  const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
  const pose = new Matrix4();
  let nearest = Infinity;
  for (let i = 0; i < 400; i++) {
    people.step(0.05, 150);
    const guest = people.pets.poses[0]!.elements;
    for (let j = 0; j < shadows.count; j++) {
      if (j === 10) continue;
      shadows.getMatrixAt(j, pose);
      nearest = Math.min(nearest, Math.hypot(pose.elements[12] - guest[12], pose.elements[14] - guest[14]));
    }
  }
  expect(shadows.count).toBeGreaterThan(11);
  expect(nearest).toBeGreaterThan(0.48);
  people.dispose();
});

it("keeps the active wagon moving through a Realm redraw", () => {
  const { village, shops } = openShops();
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const life = { plots: shops, ...identity, cart: false };
  const wagon = () => {
    const marks = scene.getObjectByName("Village contact shadows") as InstancedMesh;
    const pose = new Matrix4();
    marks.getMatrixAt(marks.count - 4, pose);
    return new Vector3().setFromMatrixPosition(pose);
  };
  people.update(village, life, 3);
  const start = wagon();
  for (let i = 0; i < 30; i++) people.step(0.05);
  const moving = wagon();
  expect(moving.distanceTo(start)).toBeGreaterThan(0.2);
  people.update(openShops().village, life, 3);
  expect(wagon()).toEqual(moving);
  people.dispose();
});

it("keeps the full delivery routes while a pet walks home", () => {
  const { village, shops } = openShops();
  const people = new VillageWalkers(new Scene(), FLAT_TERRAIN_SURFACE);
  const waiting = { id: 81n, kind: 12, looks: 0n };
  const life = { plots: shops, ...identity, cart: false };
  people.update(village, { ...life, waiting }, 3);
  const home = { ...shops[1]!, category: BuildingType.Pasture, pets: [waiting] };
  const housed = { ...life, plots: [shops[0]!, home, ...shops.slice(2)] };
  people.update(village, housed, 3);
  const routes = () => people["traffic"].deliveries.map(({ path }) => path.map(cornerKey));
  const moving = routes();
  expect(moving).toHaveLength(2);
  for (const path of nonEmpty(moving)) expect(path.at(-1)).toBe(cornerKey(village.castleDoor));
  people.step(4);
  people.update(village, housed, 3);
  expect(routes()).toEqual(moving);
  people.dispose();
});

it("keeps carts out of the narrow street between the mill and joined Gardens", () => {
  const { plots } = town(4);
  const at = (col: number, row: number) => plots.find((p) => p.col === castle.col + col && p.row === castle.row + row)!;
  const built = [at(-1, 1), at(0, 1)].map((p) => ({ ...p, category: BuildingType.ResourceWheat, producing: true }));
  const wild = [-3, -2, -1].map((col) => ({ ...at(col, 2), category: BuildingType.Garden }));
  const village = createHexceptionVillage({ castle, boardRadius: 4, built, paved: [castle], wild, paving: 3 });
  const traffic = new VillageTraffic();
  Array.from(traffic.update(village, { plots: [...built, ...wild], ...identity, cart: false }, 4));
  expect(village.doorAt(latticeToWorld(built[0]!.col, built[0]!.row)).links.length).toBeGreaterThan(0);
  expect(traffic.deliveries.map(({ path }) => path[0])).not.toContain(
    village.doorAt(latticeToWorld(built[0]!.col, built[0]!.row)),
  );
  const open = openShops();
  Array.from(traffic.update(open.village, { ...identity, plots: open.shops, cart: false }, 2));
  expect(traffic.deliveries).toHaveLength(2);
});

it("parks the second cart clear of the other route while the first delivers", () => {
  const { village, shops } = openShops();
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, { plots: shops, ...identity, cart: false }, 2);
  const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
  const pose = new Matrix4();
  const arrived = new Set<number>();
  let closest = Infinity;
  for (let i = 0; i < 1200; i++) {
    people.step(0.05, 150);
    const carts = Array.from({ length: 4 }, (_, j) => {
      shadows.getMatrixAt(shadows.count - 4 + j, pose);
      return new Vector3().setFromMatrixPosition(pose);
    });
    for (const j of [0, 2]) {
      const p = carts[j]!;
      if (Math.hypot(p.x - village.castleDoor.x, p.z - village.castleDoor.z) < FOOT_WIDTH + 0.001) arrived.add(j);
      for (const q of carts.slice(2 - j, 4 - j)) closest = Math.min(closest, p.distanceTo(q));
    }
  }
  expect(arrived).toEqual(new Set([0, 2]));
  expect(closest).toBeGreaterThan(0.42);
  people.dispose();
});

it("keeps moving feet clear of the timber and at most one visitor resting by the builder", () => {
  const { plots } = town(4);
  const free = plots.find((p) => p.row === castle.row && p.col === castle.col - 1)!;
  const built = plots.filter((p) => p !== free);
  const village = createHexceptionVillage({ castle, boardRadius: 4, built, paved: [castle], wild: [], paving: 3 });
  const at = latticeToWorld(free.col, free.row);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, { plots: built, ...identity, cart: false }, 4, free);
  const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
  expect(shadows.count).toBe(25);
  const matrix = new Matrix4();
  let peak = 0;
  let nearest = Infinity;
  for (let i = 0; i < 400; i++) {
    if (i === 50) people.showBuilder(false);
    if (i === 300) people.showBuilder(true);
    people.step(0.05);
    let count = 0;
    for (let j = 0; j < shadows.count; j++) {
      shadows.getMatrixAt(j, matrix);
      const gap = Math.hypot(matrix.elements[12] - at.x, matrix.elements[14] - at.z);
      if (j < shadows.count - 1) nearest = Math.min(nearest, gap);
      if (gap < 1 && matrix.elements[13] > -1 && (j === shadows.count - 1 || people["traffic"].walkers[j]!.wait > 0))
        count++;
    }
    peak = Math.max(peak, count);
  }
  expect(nearest).toBeGreaterThan(0.5);
  expect(peak).toBeGreaterThan(0);
  expect(peak).toBeLessThanOrEqual(2);
  people.dispose();
});
