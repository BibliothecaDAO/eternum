import { nonEmpty } from "@/testing/non-empty";
import { type InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { createWorldFxRuntime } from "./world-fx-runtime";

describe("WorldFxRuntime", () => {
  it("syncs persistent flame emitters and expires absent emitters", () => {
    const scene = new Scene();
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene });

    runtime.sync([{ id: "forge:1", kind: "flame", position: new Vector3(1, 0, 2), scale: 1.2, seed: 7 }]);
    runtime.update(1 / 60);

    expect(runtime.getStats()).toMatchObject({ activeEmitters: 1 });
    expect(runtime.getStats().activeAdditiveParticles).toBeGreaterThan(0);
    expect(runtime.getStats().activeSmokeParticles).toBeGreaterThan(0);

    runtime.sync([]);
    expect(runtime.getStats().activeEmitters).toBe(0);
    runtime.dispose();
  });

  it("skips idle billboards and wakes the pools on the first impact", () => {
    const camera = new PerspectiveCamera();
    const runtime = createWorldFxRuntime({ camera, scene: new Scene() });
    const align = vi.spyOn(camera, "getWorldQuaternion");
    runtime.update(1 / 60);
    expect(align).not.toHaveBeenCalled();
    runtime.emit({ kind: "impact", normal: new Vector3(0, 1, 0), position: new Vector3(), seed: 91 });
    expect(align).toHaveBeenCalledTimes(2);
    expect(runtime.getStats().activeRings).toBe(1);
    runtime.dispose();
  });

  it("makes an impact burst visible atomically and settles its handle", async () => {
    const scene = new Scene();
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene });
    const handle = runtime.emit({
      kind: "impact",
      normal: new Vector3(0, 1, 0),
      position: new Vector3(0, 0, 0),
      seed: 91,
    });

    expect(runtime.getStats()).toMatchObject({ activeAdditiveParticles: 19, activeRings: 1, activeSmokeParticles: 5 });

    for (let index = 0; index < 100; index += 1) runtime.update(1 / 60);
    await handle.promise;
    expect(runtime.getStats()).toMatchObject({ activeAdditiveParticles: 0, activeRings: 0, activeSmokeParticles: 0 });
    runtime.dispose();
  });

  it("raises a crown of light from the army and clears the tile after the pulse", async () => {
    const scene = new Scene();
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene });
    const pulse = runtime.emit({ kind: "power-up", position: new Vector3(3, 0, 4) });
    const rays = scene.getObjectByName("world-fx-additive-particles") as InstancedMesh;
    const tips = () =>
      Array.from({ length: rays.count }, (_, index) => {
        const matrix = new Matrix4();
        rays.getMatrixAt(index, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
      });
    const distance = ({ x, z }: Vector3) => Math.hypot(x - 3, z - 4);
    const start = tips();
    expect(runtime.getStats()).toMatchObject({ activeAdditiveParticles: 16, activeRings: 1, activeSmokeParticles: 0 });
    for (let frame = 0; frame < 10; frame++) runtime.update(0.05);
    expect(tips()).toHaveLength(16);
    nonEmpty(tips()).forEach((tip, index) => {
      expect(tip.y).toBeGreaterThan(start[index]!.y);
      expect(distance(tip)).toBeLessThan(distance(start[index]!));
    });
    for (let frame = 0; frame < 16; frame++) runtime.update(0.05);
    await pulse.promise;
    expect(runtime.getStats()).toMatchObject({ activeAdditiveParticles: 0, activeRings: 0 });
    runtime.dispose();
  });

  it("shows a blow as one short star without dust, then nothing", async () => {
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene: new Scene() });
    const shown = () => {
      const { activeAdditiveParticles, activeRings, activeSmokeParticles } = runtime.getStats();
      return { flash: activeAdditiveParticles, rings: activeRings, dust: activeSmokeParticles };
    };
    const blow = runtime.emit({ kind: "blow", isGreat: true, position: new Vector3(0.6, 0.5, 0) });
    expect(shown()).toEqual({ flash: 11, rings: 0, dust: 0 });
    for (let index = 0; index < 10; index += 1) runtime.update(1 / 60);
    await blow.promise;
    expect(shown()).toEqual({ flash: 0, rings: 0, dust: 0 });
    runtime.dispose();
  });

  it("draws a blow's star nearer the camera on the same line of sight, so no body hides it", () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    camera.position.set(0, 10, 0);
    camera.updateMatrixWorld();
    const runtime = createWorldFxRuntime({ camera, scene });
    runtime.emit({ kind: "blow", isGreat: true, position: new Vector3(0, 0.5, 0) });
    const star = new Matrix4();
    (scene.getObjectByName("world-fx-additive-particles") as InstancedMesh).getMatrixAt(0, star);
    const at = new Vector3().setFromMatrixPosition(star);
    expect([at.x, at.z]).toEqual([0, 0]);
    expect(at.y).toBeCloseTo(1.4);
    runtime.dispose();
  });

  it("makes a dust burst of the asked size visible at once and lets it settle", async () => {
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene: new Scene() });
    const handle = runtime.emit({ kind: "burst", count: 24, position: new Vector3(2, 0.1, -1), seed: 5 });

    expect(runtime.getStats()).toMatchObject({ activeAdditiveParticles: 0, activeRings: 0, activeSmokeParticles: 24 });

    for (let index = 0; index < 90; index += 1) runtime.update(1 / 60);
    await handle.promise;
    expect(runtime.getStats().activeSmokeParticles).toBe(0);
    runtime.dispose();
  });

  it("produces the same fingerprint for the same seed and timeline", () => {
    const first = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene: new Scene() });
    const second = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene: new Scene() });
    const emitter = { id: "flame", kind: "flame" as const, position: new Vector3(0, 0, 0), seed: 123 };

    first.sync([emitter]);
    second.sync([emitter]);
    for (const delta of [1 / 60, 1 / 30, 1 / 60, 0.05]) {
      first.update(delta);
      second.update(delta);
    }

    expect(first.getStats().fingerprint).toBe(second.getStats().fingerprint);
    first.dispose();
    second.dispose();
  });

  it("rejects invalid inputs and disposes owned scene state idempotently", () => {
    const scene = new Scene();
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene });

    expect(() => runtime.emit({ kind: "impact", position: new Vector3(Number.NaN, 0, 0), seed: 1 })).toThrow(
      "finite coordinates",
    );
    expect(scene.getObjectByName("world-fx-runtime")).toBeDefined();

    runtime.dispose();
    runtime.dispose();
    expect(scene.getObjectByName("world-fx-runtime")).toBeUndefined();
  });
});
