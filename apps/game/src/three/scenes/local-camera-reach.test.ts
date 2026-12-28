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
  it("lets an upright phone pull back until a Kingdom's and an Empire's outermost plots fit inside the screen", () => {
    for (const plotRadius of [3, 4]) {
      const distance = localCameraMaxDistance({ plotRadius, aspect: PHONE, fovDegrees: 45 });
      // The outermost plot's far edge, (radius + ½) plots of √3 from the castle, with a tenth more beside it.
      expect(halfWidthSeen(distance, PHONE)).toBeCloseTo((plotRadius + 0.5) * Math.sqrt(3) * 1.1, 6);
    }
    expect(localCameraMaxDistance({ plotRadius: 3, aspect: PHONE, fovDegrees: 45 })).toBeCloseTo(34.84, 2);
    expect(localCameraMaxDistance({ plotRadius: 4, aspect: PHONE, fovDegrees: 45 })).toBeCloseTo(44.79, 2);
  });

  it("keeps the view's own limit where the board already fits, as on a desktop", () => {
    expect(localCameraMaxDistance({ plotRadius: 4, aspect: DESKTOP, fovDegrees: 45 })).toBe(
      LOCAL_CAMERA_ZOOM.maxDistance,
    );
    expect(localCameraMaxDistance({ plotRadius: 1, aspect: PHONE, fovDegrees: 45 })).toBe(
      LOCAL_CAMERA_ZOOM.maxDistance,
    );
  });
});

const centre = latticeToWorld(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
const castle = new Vector3(centre.x, 0, centre.z);
it.each([1, 2, 3, 4])(
  "holds the camera inside all six edges of a radius %i Realm without changing zoom or heading",
  (radius) => {
    const offset = new Vector3(0, 8, 6);
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * i) / 6;
      const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const previous = castle.clone();
      const target = castle.clone().addScaledVector(direction, 100);
      const eye = target.clone().add(offset);
      holdRealmPan(eye, target, previous, radius);
      expect(target.distanceTo(castle)).toBeCloseTo(radius * (i % 2 === 0 ? Math.sqrt(3) : 1.5));
      expect(eye.clone().sub(target).distanceTo(offset)).toBeCloseTo(0);
      expect(previous).toEqual(target);
      target.addScaledVector(direction, -0.2);
      eye.addScaledVector(direction, -0.2);
      const inward = target.clone();
      holdRealmPan(eye, target, previous, radius);
      expect(target).toEqual(inward);
    }
  },
);
it("slows an outward drag in the last stretch, but leaves a pan through the middle alone", () => {
  const target = castle.clone();
  const previous = castle.clone();
  const eye = castle.clone().add(new Vector3(0, 8, 6));
  target.z += 2;
  eye.z += 2;
  holdRealmPan(eye, target, previous, 2);
  expect(target.z).toBe(castle.z + 2);
  target.z += 1;
  eye.z += 1;
  holdRealmPan(eye, target, previous, 2);
  expect(target.z - castle.z).toBeCloseTo(3 - 0.6 / Math.E);
});
