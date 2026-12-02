// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HexagonScene } from "../scenes/hexagon-scene";
import { SPIRE_DIVE_INSIDE } from "../scenes/worldmap-spire-dive";
import { SceneName } from "../types";
import { SceneFlight, canFlyBetweenScenes } from "./scene-flight";

function scene(presentable: Promise<void> = Promise.resolve(), options: { crossLayer?: boolean } = {}) {
  const camera = { position: new Vector3(0, 20, 20) };
  const cancel = vi.fn();
  const handBack = vi.fn();
  return {
    getCamera: () => camera,
    getCameraTargetPosition: () => new Vector3(),
    getLocationCoordinates: vi.fn(() => ({ x: 10, z: 20 })),
    isCrossLayerFlightTarget: () => Boolean(options.crossLayer),
    cameraAnimate: vi.fn(() => cancel),
    moveCameraToXYZ: vi.fn(),
    holdCamera: vi.fn(() => handBack),
    whenPresentable: () => presentable,
    cancel,
    handBack,
  };
}
beforeEach(() => {
  vi.useFakeTimers();
  const canvas = document.createElement("canvas");
  canvas.id = "main-canvas";
  document.body.append(canvas);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ transferFromImageBitmap: vi.fn() } as never);
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(() => Promise.resolve({ close: vi.fn() })),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

it("uses camera flights only between world and realm, respecting reduced motion", () => {
  expect(canFlyBetweenScenes(SceneName.WorldMap, SceneName.Hexception, false)).toBe(true);
  expect(canFlyBetweenScenes(SceneName.Hexception, SceneName.WorldMap, false)).toBe(true);
  expect(canFlyBetweenScenes(SceneName.WorldMap, SceneName.Hexception, true)).toBe(false);
  expect(canFlyBetweenScenes(undefined, SceneName.WorldMap, false)).toBe(false);
});
it("holds the outgoing frame through setup, then crossfades as the incoming camera settles", async () => {
  const outgoing = scene();
  const incoming = scene();
  const flight = new SceneFlight(outgoing as unknown as HexagonScene, SceneName.Hexception);
  const completion = flight.flyOut();
  expect(outgoing.cameraAnimate).toHaveBeenCalledWith(expect.any(Vector3), new Vector3(10, 0, 20), 0.45);
  // The flight owns the outgoing camera from flyOut until it hands the original camera back.
  expect(outgoing.holdCamera).toHaveBeenCalledOnce();
  expect(outgoing.handBack).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(500);
  const source = document.querySelector("canvas")!;
  expect(document.querySelector('[data-scene-transition="frame"]')).toBeNull();
  flight.onFrameRendered(source, SceneName.WorldMap);
  await expect(completion).resolves.toBe(true);
  expect(document.querySelector('[data-scene-transition="frame"]')).not.toBeNull();
  expect(outgoing.cancel).toHaveBeenCalledOnce();
  expect(outgoing.handBack).toHaveBeenCalledOnce();
  flight.reveal(incoming as unknown as HexagonScene);
  await vi.advanceTimersByTimeAsync(500);
  expect(incoming.cameraAnimate).toHaveBeenCalledWith(new Vector3(0, 20, 20), new Vector3(), 0.3);
  expect(document.querySelector('[data-scene-transition="frame"]')).not.toBeNull();
  flight.onFrameRendered(source, SceneName.WorldMap);
  expect(document.querySelector('[data-scene-transition="frame"]')).not.toBeNull();
  flight.onFrameRendered(source, SceneName.Hexception);
  await vi.advanceTimersByTimeAsync(200);
  expect(document.querySelector('[data-scene-transition="frame"]')).toBeNull();
});
it("cancels an interrupted flight and removes its timer without touching a destroyed scene", async () => {
  const outgoing = scene();
  const flight = new SceneFlight(outgoing as unknown as HexagonScene, SceneName.Hexception);
  const completion = flight.flyOut();
  flight.destroy();
  await expect(completion).resolves.toBe(false);
  expect(outgoing.cancel).toHaveBeenCalledOnce();
  expect(outgoing.moveCameraToXYZ).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
  // The camera never came back through a restore, so the cancel itself hands it back to the scene.
  expect(outgoing.handBack).toHaveBeenCalledOnce();
  flight.destroy();
  expect(outgoing.handBack).toHaveBeenCalledOnce();
});

it("snapshots the just-rendered buffer on the GPU before restoring the outgoing camera", async () => {
  const outgoing = scene();
  const flight = new SceneFlight(outgoing as unknown as HexagonScene, SceneName.Hexception);
  const source = document.querySelector("canvas")!;
  const transfer = vi.fn();
  vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue({ transferFromImageBitmap: transfer } as never);
  const snapshot = vi.mocked(createImageBitmap).mockImplementation(() => {
    expect(outgoing.moveCameraToXYZ).not.toHaveBeenCalled();
    return Promise.resolve({ close: vi.fn() } as never);
  });
  const completion = flight.flyOut();
  flight.onFrameRendered(source, SceneName.WorldMap);
  expect(snapshot).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(450);
  expect(snapshot).not.toHaveBeenCalled();
  flight.onFrameRendered(source, SceneName.WorldMap);
  await expect(completion).resolves.toBe(true);
  expect(snapshot).toHaveBeenCalledWith(source);
  expect(HTMLCanvasElement.prototype.getContext).toHaveBeenCalledWith("bitmaprenderer");
  await vi.advanceTimersByTimeAsync(0);
  expect(transfer).toHaveBeenCalledOnce();
  flight.destroy();
});

it("dives straight in-place without panning when entering the realm from another layer", async () => {
  const outgoing = scene(Promise.resolve(), { crossLayer: true });
  const incoming = scene();
  const flight = new SceneFlight(outgoing as unknown as HexagonScene, SceneName.Hexception);
  const completion = flight.flyOut();
  const expectedDivePos = new Vector3(0, 20 * SPIRE_DIVE_INSIDE, 20 * SPIRE_DIVE_INSIDE);
  expect(outgoing.getLocationCoordinates).not.toHaveBeenCalled();
  expect(outgoing.cameraAnimate).toHaveBeenCalledWith(expectedDivePos, new Vector3(0, 0, 0), 0.45, undefined, {
    ease: "power2.in",
  });
  await vi.advanceTimersByTimeAsync(500);
  const source = document.querySelector("canvas")!;
  flight.onFrameRendered(source, SceneName.WorldMap);
  await expect(completion).resolves.toBe(true);
  flight.reveal(incoming as unknown as HexagonScene);
  await vi.advanceTimersByTimeAsync(0);
  expect(incoming.cameraAnimate).toHaveBeenCalledWith(new Vector3(0, 20, 20), new Vector3(0, 0, 0), 0.35, undefined, {
    ease: "power2.out",
  });
  flight.onFrameRendered(source, SceneName.Hexception);
  await vi.advanceTimersByTimeAsync(200);
  expect(document.querySelector('[data-scene-transition="frame"]')).toBeNull();
});

it("cancels a cross-layer dive cleanly if interrupted before capture", async () => {
  const outgoing = scene(Promise.resolve(), { crossLayer: true });
  const flight = new SceneFlight(outgoing as unknown as HexagonScene, SceneName.Hexception);
  const completion = flight.flyOut();
  await vi.advanceTimersByTimeAsync(200);
  flight.destroy();
  await expect(completion).resolves.toBe(false);
  expect(outgoing.cancel).toHaveBeenCalledOnce();
  expect(outgoing.handBack).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
