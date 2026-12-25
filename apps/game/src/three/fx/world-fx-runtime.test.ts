import { type InstancedMesh, Matrix4, PerspectiveCamera, Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";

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

  it("flies an arrow from the bow to the foe in its time, then draws nothing", async () => {
    const scene = new Scene();
    const runtime = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene });
    const arrow = runtime.emit({
      kind: "arrow",
      position: new Vector3(0, 0.6, 0),
      to: new Vector3(1, 0.5, 0),
      seconds: 0.2,
    });
    const mesh = scene.getObjectByName("world-fx-arrows") as InstancedMesh;
    const tipAt = () => {
      const placed = new Matrix4();
      mesh.getMatrixAt(0, placed);
      return new Vector3().setFromMatrixPosition(placed);
    };
    expect([runtime.getStats().activeArrows, runtime.getStats().drawCalls, tipAt().x]).toEqual([1, 1, 0]);
    for (let index = 0; index < 4; index += 1) runtime.update(0.025);
    expect(tipAt().x).toBeCloseTo(0.5);
    expect(tipAt().y).toBeGreaterThan(0.6);
    for (let index = 0; index < 5; index += 1) runtime.update(0.025);
    await arrow.promise;
    expect([runtime.getStats().activeArrows, mesh.visible]).toEqual([0, false]);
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
