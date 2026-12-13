import { DataTexture } from "three";
import { describe, expect, it } from "vitest";
import { terrainHexToWorld, terrainNeighborCoordinates } from "./terrain-coordinates";
import { resolveFogRevealDirection, TerrainFogReveal } from "./terrain-fog-reveal";

describe("directional exploration reveal", () => {
  it("travels from all six explorer origins, including negative odd rows", () => {
    const target = { col: -8, row: -3 };
    const to = terrainHexToWorld(target.col, target.row);
    for (const origin of terrainNeighborCoordinates(target.col, target.row)) {
      const from = terrainHexToWorld(origin.col, origin.row);
      const direction = resolveFogRevealDirection(target, origin, [0, 0]);
      expect(Math.hypot(...direction)).toBeCloseTo(1);
      expect((from.x - to.x) * direction[0] + (from.z - to.z) * direction[1]).toBeLessThan(0);
    }
    expect(resolveFogRevealDirection(target, undefined, [-1, 0])).toEqual([1, -0]);
  });

  it("ends after its 120 ms without uploading a texture each animation frame or restarting duplicates", () => {
    const reveal = new TerrainFogReveal();
    reveal.start(-2, 3, [1, 0]);
    const map = (reveal as unknown as { map: DataTexture }).map;
    const version = map.version;
    reveal.update(0.06);
    reveal.start(-2, 3, [0, 1]);
    expect(reveal.size).toBe(1);
    expect(map.version).toBe(version);
    reveal.update(0.06);
    expect(reveal.size).toBe(0);
    expect(map.version).toBe(version);
    reveal.dispose();
  });

  it("keeps neighboring cells inactive and retains simultaneous reveal directions", () => {
    const reveal = new TerrainFogReveal();
    reveal.start(-2, -3, [1, 0]);
    reveal.start(0, -3, [-1, 0]);
    const map = (reveal as unknown as { map: DataTexture }).map;
    expect(map.image.width).toBe(3);
    expect(Array.from(map.image.data!)).toEqual(Array.from(Float32Array.of(0, 1, 0, 0.12, 0, 0, 0, 0, 0, -1, 0, 0.12)));
    reveal.dispose();
  });

  it("makes reduced-motion discovery immediate and finishes active sweeps", () => {
    const reveal = new TerrainFogReveal();
    reveal.start(0, 0, [1, 0]);
    reveal.setReducedMotion(true);
    expect(reveal.size).toBe(0);
    reveal.start(1, 0, [1, 0]);
    expect(reveal.size).toBe(0);
    reveal.dispose();
  });

  it("holds covered land until a ring sweeps outward over it, each cell clearing as the ring arrives", () => {
    const reveal = new TerrainFogReveal();
    reveal.hold(0, 0);
    reveal.hold(4, 0);
    reveal.flush();
    const starts = () => {
      const { data, width } = (reveal as unknown as { map: DataTexture }).map.image;
      return [data![0], data![(width - 1) * 4]] as [number, number];
    };
    expect(Math.min(...starts())).toBeGreaterThan(1e6);
    const far = terrainHexToWorld(4, 0);
    const near = terrainHexToWorld(0, 0);
    reveal.update(2);
    reveal.sweepHeld({ centre: near, reach: 2 * Math.hypot(far.x - near.x, far.z - near.z), seconds: 3 });
    expect(starts()).toEqual([2, 3.5]);
    reveal.releaseHeld(0, 0);
    reveal.releaseHeld(4, 0);
    reveal.flush();
    expect((reveal as unknown as { count: { value: number } }).count.value).toBe(0);

    reveal.hold(0, 0);
    reveal.hold(4, 0);
    reveal.flush();
    expect(Math.min(...starts())).toBeGreaterThan(1e6);
    reveal.dispose();
  });

  it("tells who waits on a cell once half its fog has cleared, its sweep queued or running, and on a cleared sweep", () => {
    const reveal = new TerrainFogReveal();
    const told: string[] = [];
    reveal.start(4, 4, [1, 0]);
    reveal.whenHalfClear(4, 4, () => told.push("running"));
    reveal.whenHalfClear(9, 9, () => told.push("queued"));
    reveal.update(0.05);
    expect(told).toEqual([]);
    reveal.update(0.02);
    expect(told).toEqual(["running"]);
    reveal.start(9, 9, [0, 1]);
    reveal.update(0.06);
    expect(told).toEqual(["running", "queued"]);

    reveal.start(5, 5, [1, 0]);
    reveal.whenHalfClear(5, 5, () => told.push("cut short"));
    reveal.setReducedMotion(true);
    expect(told.at(-1)).toBe("cut short");
    reveal.dispose();
  });
});
