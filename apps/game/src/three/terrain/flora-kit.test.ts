import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { Group, Mesh } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FLORA_SPECIES, buildFloraSpeciesGeometry, buildFloraSpeciesMesh, getFloraSpeciesMetadata } from "./flora-kit";
import { EVERY_LAYER_BIOME } from "./layer-biomes";
import {
  LAYER_PROP_IDS,
  PROCEDURAL_FLORA_IDS,
  SHIPPED_FLORA_IDS,
  SHIPPED_FLORA_SPECIES,
  TERRAIN_PROP_ARCHETYPE_IDS,
  getTerrainPropSpeciesMetadata,
  type ShippedFloraId,
} from "./terrain-prop-catalog";
import { getLayerPropBiomes } from "./terrain-props";

const VARIANT_DIFFERENCE = 0.05;
const SHIPPED_FLORA_DIRECTORY = fileURLToPath(new URL("../../../public/models/terrain-flora", import.meta.url));
const REQUIRED_GLB_ATTRIBUTES = ["POSITION", "NORMAL", "COLOR_0", "_WIND_WEIGHT", "_WIND_BEND", "_GLOW"] as const;

interface GlbJsonChunk {
  nodes?: Array<{ name?: string; mesh?: number }>;
  meshes?: Array<{
    primitives: Array<{
      attributes: Record<string, number>;
      indices?: number;
    }>;
  }>;
  accessors?: Array<{ count: number }>;
}

function readGlbJson(filePath: string): { bytes: number; gltf: GlbJsonChunk } {
  const buffer = readFileSync(filePath);
  const jsonLength = buffer.readUInt32LE(12);
  const gltf = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")) as GlbJsonChunk;
  return { bytes: buffer.length, gltf };
}

function createFakeShippedFloraGltf(three: typeof import("three"), id: ShippedFloraId): { scene: Group } {
  const geometry = new three.BufferGeometry();
  geometry.setAttribute("position", new three.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geometry.setAttribute("normal", new three.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  geometry.setAttribute("color", new three.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
  geometry.setAttribute("_wind_weight", new three.Float32BufferAttribute([0, 0, 1], 1));
  geometry.setAttribute("_wind_bend", new three.Float32BufferAttribute([0, 0, 1], 1));
  geometry.setAttribute("_glow", new three.Float32BufferAttribute([0, 0, 0], 1));
  const mesh = new three.Mesh(geometry);
  mesh.name = `${id}-a`;
  const scene = new three.Group();
  scene.add(mesh);
  return { scene };
}

describe("hybrid terrain flora catalog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("ships only the five leaf-card GLBs and builds the remaining 17 species procedurally", () => {
    const shippedFiles = existsSync(SHIPPED_FLORA_DIRECTORY) ? readdirSync(SHIPPED_FLORA_DIRECTORY).toSorted() : [];
    expect(shippedFiles).toEqual([...SHIPPED_FLORA_IDS].map((id) => `${id}.glb`).toSorted());
    expect(Object.keys(FLORA_SPECIES).toSorted()).toEqual([...PROCEDURAL_FLORA_IDS].toSorted());
    expect(SHIPPED_FLORA_IDS.length + PROCEDURAL_FLORA_IDS.length).toBe(TERRAIN_PROP_ARCHETYPE_IDS.length);

    for (const id of SHIPPED_FLORA_IDS) {
      const spec = SHIPPED_FLORA_SPECIES[id];
      const { bytes, gltf } = readGlbJson(join(SHIPPED_FLORA_DIRECTORY, `${id}.glb`));
      expect(bytes, id).toBe(spec.bytes);
      const nodes = gltf.nodes ?? [];
      expect(
        nodes.map((node) => node.name),
        id,
      ).toEqual([`${id}-a`, `${id}-b`, `${id}-c`]);
      const triangles = nodes.map((node) => {
        const primitive = gltf.meshes?.[node.mesh ?? -1]?.primitives[0];
        expect(primitive, `${id}:${node.name}`).toBeDefined();
        for (const attribute of REQUIRED_GLB_ATTRIBUTES) {
          expect(primitive!.attributes[attribute], `${id}:${node.name}:${attribute}`).toBeTypeOf("number");
        }
        const accessorIndex = primitive!.indices ?? primitive!.attributes.POSITION;
        return (gltf.accessors?.[accessorIndex]?.count ?? 0) / 3;
      });
      expect(triangles, id).toEqual(spec.triangles);
      const meta = getTerrainPropSpeciesMetadata(id);
      expect(meta).toMatchObject({ id, bytes: spec.bytes, radius: spec.radius, source: "glb" });
    }
  });

  it("loads all 22 terrain prop archetypes through the hybrid asset cache", async () => {
    vi.resetModules();
    const three = await import("three");
    const { gltfLoader } = await import("../utils/gltf-loader");
    const { loadTerrainPropCatalog } = await import("./terrain-prop-asset-cache");
    const pathToId = new Map<string, ShippedFloraId>(
      SHIPPED_FLORA_IDS.map((id) => [SHIPPED_FLORA_SPECIES[id].path, id]),
    );
    const loadSpy = vi.spyOn(gltfLoader, "loadAsync").mockImplementation(async (url: string) => {
      const id = pathToId.get(url);
      if (!id) throw new Error(`Unexpected terrain flora GLB path: ${url}`);
      return createFakeShippedFloraGltf(three, id) as unknown as Awaited<ReturnType<typeof gltfLoader.loadAsync>>;
    });

    const catalog = await loadTerrainPropCatalog();
    expect(loadSpy).toHaveBeenCalledTimes(SHIPPED_FLORA_IDS.length);

    for (const archetype of TERRAIN_PROP_ARCHETYPE_IDS) {
      const object = catalog.scene.getObjectByName(archetype);
      expect(object, archetype).toBeInstanceOf(three.Mesh);
      const geometry = (object as Mesh).geometry;
      expect(geometry.getAttribute("position").count).toBeGreaterThan(0);
      expect(geometry.getAttribute("normal").count).toBeGreaterThan(0);
      expect(geometry.getAttribute("color").count).toBeGreaterThan(0);
      expect(geometry.getAttribute("_wind_weight").count).toBeGreaterThan(0);
      expect(geometry.getAttribute("_wind_bend").count).toBeGreaterThan(0);
      expect(geometry.getAttribute("_glow").count).toBeGreaterThan(0);
    }
  });

  it.each(PROCEDURAL_FLORA_IDS)(
    "builds valid, non-degenerate, bounded geometry for %s across all variants",
    (archetype) => {
      const meta = getFloraSpeciesMetadata(archetype);
      expect(meta.height).toBeGreaterThan(0);
      expect(meta.radius).toBeGreaterThan(0);
      expect(meta.variants).toBeGreaterThanOrEqual(3);

      for (let seed = 0; seed < meta.variants; seed++) {
        const raw = buildFloraSpeciesMesh(archetype, seed);
        const triangleCount = raw.positions.length / 9;
        expect(triangleCount).toBe(meta.triangles[seed]);
        expect(triangleCount).toBeGreaterThan(0);
        expect(triangleCount).toBeLessThan(800);

        for (const value of raw.positions) expect(Number.isFinite(value)).toBe(true);
        for (const value of raw.normals) expect(Number.isFinite(value)).toBe(true);
        for (const value of raw.colours) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1);
        }

        for (let tri = 0; tri < raw.positions.length; tri += 9) {
          const ax = raw.positions[tri];
          const ay = raw.positions[tri + 1];
          const az = raw.positions[tri + 2];
          const abx = raw.positions[tri + 3] - ax;
          const aby = raw.positions[tri + 4] - ay;
          const abz = raw.positions[tri + 5] - az;
          const acx = raw.positions[tri + 6] - ax;
          const acy = raw.positions[tri + 7] - ay;
          const acz = raw.positions[tri + 8] - az;
          const cx = aby * acz - abz * acy;
          const cy = abz * acx - abx * acz;
          const cz = abx * acy - aby * acx;
          expect(Math.hypot(cx, cy, cz)).toBeGreaterThan(1e-10);
        }

        const geometry = buildFloraSpeciesGeometry(archetype, seed);
        expect(geometry.boundingBox).not.toBeNull();
        expect(geometry.boundingBox!.max.y - geometry.boundingBox!.min.y).toBeGreaterThan(0);
        geometry.dispose();
      }
    },
  );

  it.each(PROCEDURAL_FLORA_IDS)("keeps %s still on its wood and at its base", (archetype) => {
    const species = FLORA_SPECIES[archetype];
    for (let seed = 0; seed < species.variants; seed++) {
      const { positions, foliage, bend } = buildFloraSpeciesMesh(archetype, seed);
      const heights: number[] = [];
      for (let offset = 1; offset < positions.length; offset += 3) heights.push(positions[offset]);
      const lowest = Math.min(...heights);
      const highest = Math.max(...heights);
      bend.forEach((weight, vertex) => {
        expect(weight).toBeGreaterThanOrEqual(0);
        expect(weight).toBeLessThanOrEqual(1);
        const nearGround = (heights[vertex] - lowest) / (highest - lowest) <= 0.05;
        if (foliage[vertex] === 0 || nearGround) expect(weight).toBe(0);
      });
    }
  });

  it.each(PROCEDURAL_FLORA_IDS)("keeps %s glow within 0 to 1, and Surface flora dark", (archetype) => {
    const surface = !LAYER_PROP_IDS.some((id) => id === archetype);
    for (let seed = 0; seed < FLORA_SPECIES[archetype].variants; seed++) {
      for (const weight of buildFloraSpeciesMesh(archetype, seed).glow) {
        expect(weight).toBeGreaterThanOrEqual(0);
        expect(weight).toBeLessThanOrEqual(1);
        if (surface) expect(weight).toBe(0);
      }
    }
  });

  it.each(EVERY_LAYER_BIOME)("lights %s with at least one glowing species", (biome) => {
    const species = LAYER_PROP_IDS.filter((id) => getLayerPropBiomes(id).includes(biome));
    expect(species.some((id) => Math.max(...buildFloraSpeciesMesh(id, 0).glow) > 0)).toBe(true);
  });

  it.each(PROCEDURAL_FLORA_IDS)("grows %s variants as different plants, never clones", (archetype) => {
    const species = FLORA_SPECIES[archetype];
    const shapes = Array.from({ length: species.variants }, (_, seed) => {
      const { positions } = buildFloraSpeciesMesh(archetype, seed);
      return { triangles: positions.length / 9, extents: extentsOf(positions) };
    });
    shapes.forEach((shape, index) => {
      for (const other of shapes.slice(index + 1)) {
        const extentChange = Math.max(
          ...shape.extents.map(
            (extent, axis) => Math.abs(extent - other.extents[axis]) / Math.max(extent, other.extents[axis]),
          ),
        );
        expect(shape.triangles !== other.triangles || extentChange >= VARIANT_DIFFERENCE).toBe(true);
      }
    });
  });

  it("bends the palm's fronds from their roots, its tips the most", () => {
    const species = FLORA_SPECIES.palm;
    for (let seed = 0; seed < species.variants; seed++) {
      const { positions, foliage, bend } = buildFloraSpeciesMesh("palm", seed);
      const points: readonly (readonly [number, number, number])[] = Array.from(
        { length: positions.length / 3 },
        (_, index) => [positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2]] as const,
      );
      const wood = points.filter((_, vertex) => foliage[vertex] === 0);
      const crown = Math.max(...wood.map(([, y]) => y));
      const top = wood.filter(([, y]) => y > crown - 0.05);
      const axis = [0, 2].map((coord) => top.reduce((sum, point) => sum + point[coord], 0) / top.length);
      const fronds = points
        .map((point, vertex) => ({
          reach: Math.hypot(point[0] - axis[0], point[2] - axis[1]),
          weight: bend[vertex],
        }))
        .filter((_, vertex) => foliage[vertex] === 1)
        .toSorted((a, b) => a.reach - b.reach);
      const share = Math.ceil(fronds.length * 0.15);
      const mean = (rows: readonly { weight: number }[]) =>
        rows.reduce((sum, { weight }) => sum + weight, 0) / rows.length;
      expect(mean(fronds.slice(-share))).toBeGreaterThan(mean(fronds.slice(0, share)) + 0.4);
    }
  });
});

function extentsOf(positions: readonly number[]): readonly [number, number, number] {
  const axes = [0, 1, 2].map((axis) => {
    let min = Infinity;
    let max = -Infinity;
    for (let offset = axis; offset < positions.length; offset += 3) {
      if (positions[offset] < min) min = positions[offset];
      if (positions[offset] > max) max = positions[offset];
    }
    return max - min;
  });
  return [axes[0], axes[1], axes[2]];
}
