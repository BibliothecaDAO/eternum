import { describe, expect, it } from "vitest";

import { LOCAL_CAMERA_ZOOM } from "@/three/constants/rendering";
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import { Vector3 } from "three";
import { latticeToWorld } from "../utils/hex-lattice";
import { holdRealmPan, localCameraMaxDistance } from "./local-camera-reach";

const PHONE = 390 / 844;
const DESKTOP = 1920 / 1080;

/** How wide a strip of ground the camera sees across the screen at this distance, from its centre to one edge. */
const halfWidthSeen = (distance: number, aspect: number) => distance * Math.tan((45 * Math.PI) / 360) * aspect;

describe("the realm view's farthest zoom", () => {
  it("pulls a quarter beyond the side walls on an upright phone at every Castle level", () => {
    for (const plotRadius of [1, 2, 3, 4]) {
      const distance = localCameraMaxDistance({ plotRadius, aspect: PHONE, fovDegrees: 45 });
      expect(halfWidthSeen(distance, PHONE)).toBeCloseTo(1.25 * (plotRadius + 0.65) * Math.sqrt(3));
    }
  });
  it("pulls a quarter beyond the front wall on a wide screen at every level", () => {
    for (const plotRadius of [1, 2, 3, 4]) {
      const distance = localCameraMaxDistance({ plotRadius, aspect: DESKTOP, fovDegrees: 45 });
      const pitch = LOCAL_CAMERA_ZOOM.pitchRadians;
      const front = plotRadius * 1.5 + 1.25;
      const depth = distance / 1.25 - front * Math.cos(pitch);
      expect((front * Math.sin(pitch)) / depth).toBeCloseTo(Math.tan(Math.PI / 8));
    }
  });
});

const centre = latticeToWorld(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
const castle = new Vector3(centre.x, 0, centre.z);
it.each([1, 2, 3, 4])(
  "holds the camera two plots past the six edges of a radius %i Realm without changing zoom or heading",
  (radius) => {
    const offset = new Vector3(0, 8, 6);
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * i) / 6;
      const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const previous = castle.clone();
      const target = castle.clone().addScaledVector(direction, 100);
      const eye = target.clone().add(offset);
      holdRealmPan(eye, target, previous, radius, { aspect: DESKTOP, fov: 45 });
      expect(target.distanceTo(castle)).toBeCloseTo((radius + 2) * (i % 2 === 0 ? Math.sqrt(3) : 1.5));
      expect(eye.clone().sub(target).distanceTo(offset)).toBeCloseTo(0);
      expect(previous).toEqual(target);
      target.addScaledVector(direction, -0.2);
      eye.addScaledVector(direction, -0.2);
      const inward = target.clone();
      holdRealmPan(eye, target, previous, radius, { aspect: DESKTOP, fov: 45 });
      expect(target).toEqual(inward);
    }
  },
);
it("slows an outward drag in the last stretch, but leaves a pan through the middle alone", () => {
  const target = castle.clone();
  const previous = castle.clone();
  const eye = castle.clone().add(new Vector3(0, 8, 6));
  target.z += 5;
  eye.z += 5;
  holdRealmPan(eye, target, previous, 2, { aspect: DESKTOP, fov: 45 });
  expect(target.z).toBe(castle.z + 5);
  target.z += 1;
  eye.z += 1;
  holdRealmPan(eye, target, previous, 2, { aspect: DESKTOP, fov: 45 });
  expect(target.z - castle.z).toBeCloseTo(6 - 0.6 / Math.E);
});
it.each([PHONE, DESKTOP])("keeps a corner in the centre at any zoom at aspect %i", (aspect) => {
  const far = localCameraMaxDistance({ plotRadius: 4, aspect, fovDegrees: 45 });
  const corner = castle.clone().add(new Vector3(4.5 * Math.sqrt(3), 0, 0));
  const target = corner.clone();
  const previous = castle.clone();
  for (const distance of [LOCAL_CAMERA_ZOOM.minDistance, LOCAL_CAMERA_ZOOM.defaultDistance, far]) {
    const beyond = castle.clone().add(new Vector3(20, 0, 0));
    const camera = beyond.clone().add(new Vector3(0, distance, 0));
    holdRealmPan(camera, beyond, previous, 4, { aspect, fov: 45 });
    if (distance === far) expect(beyond.x - castle.x).toBeCloseTo(6 * Math.sqrt(3));
    else expect(beyond.x - corner.x).toBeLessThan(halfWidthSeen(distance, aspect));
    expect(beyond.x).toBeGreaterThan(corner.x);
    const eye = target.clone().add(new Vector3(0, distance, 0));
    holdRealmPan(eye, target, previous, 4, { aspect, fov: 45 });
    expect(target).toEqual(corner);
    expect(eye.distanceTo(corner)).toBeCloseTo(distance);
  }
});
