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
  it("fits the side walls on an upright phone at every Castle level", () => {
    for (const plotRadius of [1, 2, 3, 4]) {
      const distance = localCameraMaxDistance({ plotRadius, aspect: PHONE, fovDegrees: 45 });
      expect(halfWidthSeen(distance, PHONE)).toBeCloseTo((plotRadius + 0.65) * Math.sqrt(3));
    }
  });
  it("fits the front wall at the foot of a wide screen at every level", () => {
    for (const plotRadius of [1, 2, 3, 4]) {
      const distance = localCameraMaxDistance({ plotRadius, aspect: DESKTOP, fovDegrees: 45 });
      const pitch = LOCAL_CAMERA_ZOOM.pitchRadians;
      const front = plotRadius * 1.5 + 1.25;
      const depth = distance - front * Math.cos(pitch);
      expect((front * Math.sin(pitch)) / depth).toBeCloseTo(Math.tan(Math.PI / 8));
    }
  });
});

const centre = latticeToWorld(BUILDINGS_CENTER[0], BUILDINGS_CENTER[1]);
const castle = new Vector3(centre.x, 0, centre.z);
it.each([1, 2, 3, 4])(
  "holds the camera inside all six edges of a radius %i Realm without changing zoom or heading",
  (radius) => {
    const offset = new Vector3(0, 4, 3);
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * i) / 6;
      const direction = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const previous = castle.clone();
      const target = castle.clone().addScaledVector(direction, 100);
      const eye = target.clone().add(offset);
      holdRealmPan(eye, target, previous, radius, 20);
      expect(target.distanceTo(castle)).toBeCloseTo(radius * (i % 2 === 0 ? Math.sqrt(3) : 1.5));
      expect(eye.clone().sub(target).distanceTo(offset)).toBeCloseTo(0);
      expect(previous).toEqual(target);
      target.addScaledVector(direction, -0.2);
      eye.addScaledVector(direction, -0.2);
      const inward = target.clone();
      holdRealmPan(eye, target, previous, radius, 20);
      expect(target).toEqual(inward);
    }
  },
);
it("slows an outward drag in the last stretch, but leaves a pan through the middle alone", () => {
  const target = castle.clone();
  const previous = castle.clone();
  const eye = castle.clone().add(new Vector3(0, 4, 3));
  target.z += 2;
  eye.z += 2;
  holdRealmPan(eye, target, previous, 2, 20);
  expect(target.z).toBe(castle.z + 2);
  target.z += 1;
  eye.z += 1;
  holdRealmPan(eye, target, previous, 2, 20);
  expect(target.z - castle.z).toBeCloseTo(3 - 0.6 / Math.E);
});
it.each([PHONE, DESKTOP])("pulls a panned view back to the Castle as the whole board fits at aspect %i", (aspect) => {
  const far = localCameraMaxDistance({ plotRadius: 4, aspect, fovDegrees: 45 });
  const target = castle.clone().add(new Vector3(6, 0, 0));
  const eye = target.clone().add(new Vector3(0, (far + LOCAL_CAMERA_ZOOM.minDistance) / 2, 0));
  const previous = target.clone();
  holdRealmPan(eye, target, previous, 4, far);
  expect(target.x - castle.x).toBeCloseTo(2 * Math.sqrt(3));
  eye.y = far;
  holdRealmPan(eye, target, previous, 4, far);
  expect(target.distanceTo(castle)).toBeCloseTo(0);
  expect(eye.distanceTo(castle)).toBeCloseTo(far);
});
