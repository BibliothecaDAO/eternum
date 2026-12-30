import { baseRealmKitPath } from "../structures/base-realm-kit";
import { realmGateOffset, realmWallKitPath, resolveRealmViewKit } from "../structures/realm-view-kit";
import { trianglesOf } from "../test-utils/triangles";
import { Scene, Matrix4, type InstancedMesh } from "three";
import { VillageWalkers } from "./village-walkers";
import { FLAT_TERRAIN_SURFACE } from "./terrain-surface";
import { seededRandom } from "../utils/seeded-random";
import { nonEmpty } from "@/testing/non-empty";
import { buildableRadius } from "@bibliothecadao/eternum";
import { BuildingType, RealmLevels, REALM_LEVELS } from "@bibliothecadao/types";
import gsap from "gsap";
import { expect, it, vi } from "vitest";
import { createHexceptionVillage, getLocalHexDisk } from "../scenes/hexception-terrain";
import { TERRAIN_HEX_CORNER_OFFSETS } from "./terrain-coordinates";
import { TerrainVillageMap } from "./terrain-village-map";
import { cornerKey, FOOT_WIDTH } from "./village-lanes";
import { latticeToWorld } from "../utils/hex-lattice";

it.each([...REALM_LEVELS.keys()])(
  "leaves every open plot centre clear of stationary villagers at Castle level %i",
  (level) => {
    const castle = { col: 0, row: 0 };
    const boardRadius = buildableRadius(level);
    const village = createHexceptionVillage({
      castle,
      boardRadius,
      built: [],
      paved: [castle],
      wild: [],
      paving: level,
    });
    const scene = new Scene();
    const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
    people.update(village, { realmId: 7, cart: false, plots: [] }, boardRadius);
    const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
    const pose = new Matrix4();
    const plots = getLocalHexDisk(castle, boardRadius)
      .slice(1)
      .map(({ col, row }) => latticeToWorld(col, row));
    let visible = 0;
    const occupied = new Set<{ x: number; z: number }>();
    for (let i = 0; i < 50; i++) {
      people.step(0.2);
      people.setReducedMotion(true);
      for (let slot = 0; slot < shadows.count; slot++) {
        shadows.getMatrixAt(slot, pose);
        if (pose.elements[13] < 0) continue;
        visible++;
        for (const at of plots) {
          if (Math.hypot(pose.elements[12] - at.x, pose.elements[14] - at.z) < 0.3) occupied.add(at);
        }
      }
      people.setReducedMotion(false);
    }
    people.dispose();
    expect([...occupied]).toEqual([]);
    expect(visible).toBeGreaterThan(0);
    expect(village.gateDoor.links.length).toBeGreaterThan(0);
  },
);

it("connects the gate and each door once without circling the plots", () => {
  const castle = { col: 0, row: 0 };
  const built = getLocalHexDisk(castle, 2)
    .slice(1)
    .map((plot, i) => ({ ...plot, facing: i % 6 }));
  const roads = (plots: typeof built) =>
    createHexceptionVillage({ castle, boardRadius: 3, built: plots, paved: [castle, ...plots], wild: [], paving: 2 });
  const village = roads(built);
  expect(village.roads).toEqual(roads([...built].reverse()).roads);

  const reached = new Set([village.castleDoor]);
  let links = 0;
  for (const point of reached) {
    links += point.links.length;
    for (const next of point.links) reached.add(next);
  }
  expect(reached.has(village.gateDoor)).toBe(true);
  expect(links).toBe(2 * (reached.size - 1));
  for (const { col, row, facing } of nonEmpty(built)) {
    const at = latticeToWorld(col, row);
    const offset = TERRAIN_HEX_CORNER_OFFSETS[(1 + facing) % 6]!;
    const door = village.doorAt(at);
    expect(reached.has(door)).toBe(true);
    expect(Math.hypot(door.x - at.x - offset.x, door.z - at.z - offset.z)).toBeLessThan(0.21);
  }
});

it("continues yards and grain through the middle of a shared edge and restores grass when cleared", () => {
  const castle = { col: 0, row: 0 };
  const east = { col: 1, row: 0, facing: 0 };
  const next = { col: 2, row: 0, facing: 0 };
  const surface = new TerrainVillageMap();
  const draw = (built: (typeof east)[], paved: (typeof east)[]) => {
    const village = createHexceptionVillage({
      castle,
      boardRadius: 3,
      built,
      paved: [castle, ...paved],
      wild: [],
      paving: 2,
    });
    surface.write(village);
    const { data, width } = surface.texture.image;
    const x = Math.floor(width * (0.5 + latticeToWorld(1.5, 0).x / surface.span.value));
    const start = 4 * ((width * width) / 2 + x);
    if (!(data instanceof Uint8Array)) throw new Error("Missing village pixels");
    return [data[start], data[start + 2]];
  };
  expect(draw([east, next], [east, next])).toEqual([255, 0]);
  expect(draw([east, next], [])).toEqual([0, 255]);
  expect(draw([], [])).toEqual([0, 0]);
  surface.dispose();
});

it("paves only on the upgrade to Kingdom and cancels the sweep on a still view", () => {
  const surface = new TerrainVillageMap();
  const castle = { col: 0, row: 0 };
  const village = createHexceptionVillage({
    castle,
    boardRadius: 3,
    built: [],
    paved: [castle],
    wild: [],
    paving: RealmLevels.Kingdom,
  });
  surface.write({ ...village, paving: RealmLevels.City }, true);
  expect(surface.paving.value).toBe(0);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.write(village, true);
  const [sweep] = gsap.getTweensOf(surface.paving);
  sweep!.progress(0.5);
  expect(surface.paving.value).toBeCloseTo(0.5);
  surface.write(village, false);
  expect(surface.paving.value).toBe(1);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.write({ ...village, paving: RealmLevels.Empire }, true);
  expect(surface.paving.value).toBe(1);
  expect(gsap.getTweensOf(surface.paving)).toHaveLength(0);
  surface.dispose();
});

vi.setConfig({ testTimeout: 30_000 });
it.each([1, 2, 3, 4])("reaches every door and crosses only walkable ground at radius %i", (radius) => {
  const random = seededRandom(42 + radius);
  const castle = { col: 0, row: 0 };
  const cells = getLocalHexDisk(castle, radius).slice(1);
  const surface = new TerrainVillageMap();
  for (let trial = 0; trial < 60; trial++) {
    const plots = cells
      .filter(() => trial % 2 === 0 || random() < 0.5)
      .map((cell) => ({
        ...cell,
        facing: Math.floor(random() * 6),
        category:
          trial >= 40 && random() < 0.5
            ? BuildingType.Garden
            : random() < 0.3
              ? BuildingType.Pond
              : random() < 0.3
                ? BuildingType.Pasture
                : BuildingType.ResourceWheat,
      }));
    const built = plots.filter((p) => p.category === BuildingType.ResourceWheat);
    const wild = plots.filter((p) => !built.includes(p));
    const village = createHexceptionVillage({
      castle,
      boardRadius: radius,
      built,
      paved: [castle],
      wild,
      paving: radius - 1,
    });
    if (wild.some((p) => p.category === BuildingType.Pasture)) {
      surface.write(village);
      const { width, data } = surface.texture.image;
      if (!(data instanceof Uint8Array)) throw new Error("Missing village pixels");
      for (const { a, dx, dz } of nonEmpty(village.rails ?? [])) {
        const scale = 1 / Math.hypot(dx, dz);
        const mid = { x: a.x + dx / 2, z: a.z + dz / 2 };
        const foot = { x: mid.x + dz * scale * 0.2, z: mid.z - dx * scale * 0.2 };
        if (village.allows(foot, 0.06)) throw new Error(JSON.stringify({ trial, foot }));
        const pixel = (v: number) => Math.floor(width * (0.5 + v / surface.span.value));
        const i = 4 * (pixel(mid.x - dz * scale * 0.12) + width * pixel(mid.z + dx * scale * 0.12));
        if (data[i] || data[i + 1]) throw new Error(JSON.stringify({ trial, mid, dx, dz }));
      }
    }
    const scene = new Scene();
    const people = new VillageWalkers(scene, FLAT_TERRAIN_SURFACE);
    people.update(
      village,
      {
        realmId: 7,
        cart: false,
        plots: plots.map((p) => ({
          ...p,
          producing: built.includes(p),
          paused: false,
          full: false,
          affinity: 0,
          boost: 0,
          pets: [],
        })),
      },
      radius,
    );
    const traffic = people["traffic"];
    for (let frame = 0; frame < 1000 && people["planning"]; frame++) people.step(0);
    if (people["planning"]) throw new Error("Unfinished village departures");
    for (let i = 0; i < 100; i++) people.step(0.25);
    const shadows = scene.getObjectByName("Village contact shadows") as InstancedMesh;
    const pose = new Matrix4();
    if (village.gateDoor.links.length) expect(traffic.walkers.length).toBeGreaterThan(0);
    const visits = traffic.walkers.map(() => new Set<string>());
    const last = traffic.walkers.map(() => ({ x: 0, z: 0, time: -1 }));
    const feet = traffic.walkers.map(() => ({ x: 0, z: 0, waiting: false, yaw: 0 }));
    const close = new Uint8Array(feet.length ** 2);
    for (let frame = 0; frame < 600; frame++) {
      people.step(0.1);
      traffic.walkers.forEach(({ path, wait, distance, line, slot }, i) => {
        shadows.getMatrixAt(slot, pose);
        const x = pose.elements[12],
          z = pose.elements[14],
          time = frame / 10;
        const foot = feet[i]!;
        foot.x = x;
        foot.z = z;
        foot.waiting = wait > 0;
        const edge = Math.min(line.length - 2, Math.floor(distance));
        foot.yaw = Math.atan2(line[edge + 1]!.x - line[edge]!.x, line[edge + 1]!.z - line[edge]!.z);
        for (let j = 0; j < i; j++) {
          const other = feet[j]!;
          const gap = (other.x - x) ** 2 + (other.z - z) ** 2;
          const slot = i * feet.length + j;
          close[slot] = gap < FOOT_WIDTH ** 2 - 1e-6 ? close[slot]! + 1 : 0;
          const headOn = !foot.waiting && !other.waiting && close[slot] && Math.cos(foot.yaw - other.yaw) < -0.9;
          if (headOn || close[slot]! >= 4 || (wait > 0 && other.waiting && close[slot]))
            throw new Error(JSON.stringify({ trial, time, i, j, foot, other, frames: close[slot] }));
        }
        const anchor = last[i]!;
        if (wait > 0 || distance === 0) {
          const end = distance === 0 ? path[0]! : path.at(-1)!;
          if (Math.hypot(x - end.x, z - end.z) < 0.4) visits[i]!.add(cornerKey(end));
        }
        if (wait > 0 || anchor.time < 0 || Math.hypot(x - anchor.x, z - anchor.z) > 0.2) last[i] = { x, z, time };
        else if (time - anchor.time > 2) throw new Error(JSON.stringify({ stuck: i, trial, time, x, z }));
      });
    }
    visits.forEach((v, i) => {
      if (v.size < 2) throw new Error(JSON.stringify({ trial, i, visits: [...v] }));
    });
    for (const trip of traffic.deliveries) {
      const path = traffic.cartLine(trip.path);
      for (let j = 1; j < path.length; j++) {
        const a = path[j - 1]!,
          b = path[j]!;
        const angle = Math.atan2(b.z - a.z, b.x - a.x);
        for (let i = 0; i <= 10; i++)
          for (const side of [-0.16, 0.16]) {
            const wheel = {
              x: a.x + ((b.x - a.x) * i) / 10 - Math.sin(angle) * side,
              z: a.z + ((b.z - a.z) * i) / 10 + Math.cos(angle) * side,
            };
            if (!village.allows(wheel)) throw new Error(JSON.stringify({ trial, wheel }));
          }
      }
    }
    people.dispose();
    const reached = new Set([village.castleDoor]);
    let edges = 0;
    for (const a of reached)
      for (const b of a.links) {
        edges++;
        reached.add(b);
        for (let i = 0; i <= 16; i++) {
          const p = { x: a.x + ((b.x - a.x) * i) / 16, z: a.z + ((b.z - a.z) * i) / 16 };
          if (!village.allows(p)) throw new Error(JSON.stringify({ trial, a: [a.x, a.z], b: [b.x, b.z], p }));
          for (const plot of [castle, ...plots]) {
            const c = latticeToWorld(plot.col, plot.row);
            if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 0.7 ** 2) throw new Error(JSON.stringify({ trial, plot, p }));
          }
        }
      }
    expect(edges).toBe(2 * (reached.size - 1));
    const doors = plots.map(({ col, row }) => village.doorAt(latticeToWorld(col, row)));
    const ends = new Set([village.castleDoor, village.gateDoor, ...doors]);
    for (const point of nonEmpty(reached)) if (point.links.length === 1) expect(ends.has(point)).toBe(true);
    for (const door of nonEmpty([village.gateDoor, ...doors])) {
      if (!wild.some((p) => p.category !== BuildingType.Pond) || door.links.length)
        expect(reached.has(door)).toBe(true);
      else expect(village.streets.has(cornerKey(door))).toBe(false);
    }
  }
  surface.dispose();
});

it("skirts a lake through the open gap and bridges only an unbroken ring", () => {
  const castle = { col: 0, row: 0 };
  const ring = getLocalHexDisk(castle, 1)
    .slice(1)
    .map((cell) => ({ ...cell, category: BuildingType.Pond }));
  const draw = (wild: typeof ring) =>
    createHexceptionVillage({ castle, boardRadius: 3, built: [], paved: [castle], wild, paving: 2 });
  const lake = draw(ring.filter(({ row }) => row <= 0));
  expect(lake.bridges).toHaveLength(0);
  const island = draw(ring);
  for (const { from, to } of nonEmpty(island.bridges)) {
    expect(island.allows(from)).toBe(true);
    expect(island.allows(to)).toBe(true);
  }
});

it("opens the Garden paving while keeping both sides of a joined hedge off limits", () => {
  const castle = { col: 0, row: 0 };
  const wild = [1, 2].map((col) => ({ col, row: 0, category: BuildingType.Garden }));
  const village = createHexceptionVillage({ castle, boardRadius: 3, built: [], paved: [castle], wild, paving: 2 });
  const c = latticeToWorld(1, 0);
  const edge = latticeToWorld(1.5, 0);
  expect(village.allows(c)).toBe(false);
  expect(village.allows({ x: c.x + 0.5, z: 0 })).toBe(true);
  expect(village.allows(edge)).toBe(true);
  for (const dx of [-0.08, 0, 0.08])
    for (const z of [-0.32, 0.32]) expect(village.allows({ x: edge.x + dx, z })).toBe(false);
});

it("leaves the gate disconnected when Gardens completely surround the Castle", () => {
  const castle = { col: 0, row: 0 };
  const wild = getLocalHexDisk(castle, 2)
    .slice(1)
    .map((cell) => ({ ...cell, category: BuildingType.Garden }));
  const village = createHexceptionVillage({ castle, boardRadius: 2, built: [], paved: [castle], wild, paving: 1 });
  expect(village.gateDoor.links).toEqual([]);
  expect(village.streets.has(cornerKey(village.gateDoor))).toBe(false);
  for (const { col, row } of nonEmpty(wild)) expect(village.allows(latticeToWorld(col, row))).toBe(false);
});

it("keeps the widened Empire walkway within the wall triangle budget", () => {
  const wall = resolveRealmViewKit(realmWallKitPath(baseRealmKitPath(RealmLevels.Empire), 4))!;
  expect(realmGateOffset(4).z).toBeCloseTo(7.65);
  const triangles = trianglesOf(wall.scene);
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(19_000);
});
