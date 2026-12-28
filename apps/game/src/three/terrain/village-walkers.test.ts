import { nonEmpty } from "@/testing/non-empty";
import { BUILDINGS_CENTER, BuildingType } from "@bibliothecadao/types";
import { Mesh, Scene } from "three";
import { expect, it } from "vitest";
import { createHexceptionVillage, getLocalHexDisk } from "../scenes/hexception-terrain";
import { latticeToWorld } from "../utils/hex-lattice";
import { setWorldOrigin, worldOrigin } from "../world-origin";
import { FLAT_TERRAIN_SURFACE } from "./terrain-surface";
import type { VillagePlot } from "./village-lanes";
import { VillageTraffic } from "./village-traffic";
import { VillageWalkers } from "./village-walkers";

const castle = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };

function town(radius: number) {
  const plots: VillagePlot[] = getLocalHexDisk(castle, radius)
    .slice(1)
    .map(({ col, row }) => ({
      col,
      row,
      category: BuildingType.ResourceLabor,
      paused: false,
      full: false,
      facing: 0,
      boost: 0,
      affinity: 0,
      fill: 0,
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
  people.update(village, { plots, cart: false }, radius);
  people.step(1);
  people.update(village, { plots, cart: false }, radius);
  expect(scene.children).toHaveLength(1);
  const mesh = scene.children[0] as Mesh;
  expect(mesh.geometry.index?.count).toBe(count * 50 * 3);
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
      cart: false,
      plots: plots.map((plot, i) => ({ ...plot, paused: i % 2 === 1, full: i > 0 && i % 2 === 0 })),
    };
    const townLife = new VillageTraffic();
    townLife.update(village, life, 3);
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
        key(centre.x, centre.z + 1),
        key(centre.x + village.gate.x, centre.z + village.gate.z),
        key(door.x, door.z + 1),
      ]),
    );
  } finally {
    setWorldOrigin(before);
  }
});

it("keeps each walker on the same step when the board refreshes", () => {
  const { village, plots } = town(3);
  const traffic = new VillageTraffic();
  traffic.update(village, { plots, cart: false }, 3);
  traffic.step(0.5);
  const progress = () =>
    traffic.walkers.map(({ distance, path }) => ({ distance, path: path.map(({ x, z }) => [x, z]) }));
  const before = progress();
  traffic.update(town(3).village, { plots, cart: true }, 3);
  expect(progress()).toEqual(before);
});

it("draws more visits to a boosted plot without changing a walker's speed", () => {
  const { village, plots } = town(3);
  const plot = plots[0]!;
  const door = latticeToWorld(plot.col, plot.row);
  function visits(boost: number) {
    const traffic = new VillageTraffic();
    traffic.update(village, { plots: [{ ...plot, boost }], cart: false }, 3);
    let count = 0;
    for (let second = 0; second < 1000; second++) {
      const moving = traffic.walkers.filter((walker) => walker.wait <= 0);
      traffic.step(1);
      for (const { path, wait } of moving) {
        const { x, z } = path.at(-1)!;
        if (wait > 0 && Math.hypot(x - door.x, z - door.z - 1) < 0.001) count++;
      }
    }
    return { count, speeds: traffic.walkers.map((walker) => walker.speed) };
  }
  const ordinary = visits(0);
  const boosted = visits(7500);
  expect(boosted.speeds).toEqual(ordinary.speeds);
  expect(boosted.count).toBeGreaterThan(ordinary.count);
});

it("combines crates and a waiting cart in one extra draw only while they are present", () => {
  const { village, plots } = town(4);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const full = plots.map((plot, i) => ({ ...plot, full: i < 3 }));
  people.update(village, { plots: full, cart: true }, 4);
  expect(scene.children).toHaveLength(2);
  const goods = scene.getObjectByName("Waiting goods") as Mesh;
  expect(goods.geometry.index?.count).toBe(396 * 3);
  expect(goods.geometry.groups).toEqual([]);
  people.update(village, { plots, cart: false }, 4);
  expect(scene.children).toHaveLength(1);
  expect(scene.getObjectByName("Waiting goods")).toBeUndefined();
  people.dispose();
});

it("seats company at a liked place and leaves an unpopular place empty within the same population", () => {
  const { village, plots } = town(3);
  const traffic = new VillageTraffic();
  const liked = { ...plots[0]!, affinity: 2 };
  const disliked = { ...plots[1]!, affinity: -1 };
  const life = { plots: [liked, disliked, ...plots.slice(2)], cart: false };
  traffic.update(village, life, 3);
  expect(traffic.gatherings).toEqual([liked]);
  expect(traffic.walkers).toHaveLength(16);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  people.update(village, life, 3);
  expect(scene.children).toHaveLength(1);
  expect((scene.children[0] as Mesh).geometry.index?.count).toBe(18 * 50 * 3);
  people.dispose();
});

it("keeps all occupied Pastures in one batch and removes it when empty", () => {
  const { village, plots } = town(2);
  const scene = new Scene();
  const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
  const occupied = plots.slice(0, 4).map((plot, i) => ({
    ...plot,
    fill: 1,
    pets: Array.from({ length: 4 }, (_, j) => {
      const kind = 4 * i + j + 1;
      return { id: BigInt(kind), kind, looks: 0x80808080n };
    }),
  }));
  const life = { plots: occupied, cart: false };
  people.update(village, life, 2);
  const pets = scene.getObjectByName("Pasture pets") as Mesh;
  expect(scene.children).toHaveLength(2);
  expect(new Set(pets.geometry.getAttribute("pet").array)).toEqual(new Set(Array.from({ length: 16 }, (_, i) => i)));
  expect(pets.geometry.groups).toEqual([]);
  people.step(0.3);
  people.update(village, life, 2);
  expect(scene.getObjectByName("Pasture pets")).toBe(pets);
  people.update(village, { plots, cart: false }, 2);
  expect(scene.getObjectByName("Pasture pets")).toBeUndefined();
  people.dispose();
  expect(scene.children).toEqual([]);
});

it("starts a visit at each open landmark and lets people leave after looking around", () => {
  const { village, plots } = town(3);
  const stops = [BuildingType.Pond, BuildingType.Garden, BuildingType.ResourceWheat];
  const traffic = new VillageTraffic();
  traffic.update(
    village,
    { plots: plots.map((plot, i) => ({ ...plot, category: stops[i] ?? plot.category })), cart: false },
    3,
  );
  const visiting = traffic.walkers.filter(({ wait }) => wait > 0);
  expect(visiting).toHaveLength(stops.length);
  for (const [index, walker] of nonEmpty([...visiting.entries()])) {
    const door = latticeToWorld(plots[index]!.col, plots[index]!.row);
    expect(walker.path.at(-1)?.x).toBeCloseTo(door.x);
    expect(walker.path.at(-1)?.z).toBeCloseTo(door.z + 1);
  }
  traffic.step(2);
  expect(nonEmpty(visiting).every((walker) => walker.wait > 0)).toBe(true);
  const doors = visiting.map(({ path }) => path.at(-1));
  traffic.step(5);
  expect(visiting.map(({ path }) => path[0])).toEqual(doors);
});
