import { PerspectiveCamera } from "three";
import { afterEach, expect, it } from "vitest";
import { forgetCameraView, publishCameraView, readCameraView } from "./worldmap-camera-view";

afterEach(forgetCameraView);

it("measures a ground point against the four edges of the published frame", () => {
  const camera = new PerspectiveCamera(90, 2, 0.1, 100);
  camera.position.set(0, 10, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  publishCameraView({ x: 0, z: 0 }, 10, camera);
  const reach = readCameraView()!.screenReach!;
  expect(reach(0, 0)).toBeCloseTo(0);
  expect(reach(20, 0)).toBeCloseTo(1);
  expect(reach(-20, 0)).toBeCloseTo(1);
  expect(reach(0, -10)).toBeCloseTo(1);
  expect(reach(0, 12)).toBeCloseTo(1.2);
  camera.position.x = 30;
  publishCameraView({ x: 30, z: 0 }, 10, camera);
  expect(reach(0, 0)).toBeCloseTo(0);
  expect(readCameraView()!.screenReach!(0, 0)).toBeCloseTo(1.5);
});
