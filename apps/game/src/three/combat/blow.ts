import type { Vector3 } from "three";

import type { WorldFxBlowCue } from "../fx/world-fx-runtime";
import type { LandedStrike } from "./fight-choreography";

export interface Blow {
  from: Vector3;
  on: Vector3;
  isGreat: boolean;
}

const MEETS_AT_HEIGHT = 0.5;
const MEETS_BEFORE_FOE = 0.35;

export const stepToward = (from: Vector3, to: Vector3, way: number): Vector3 =>
  to.clone().sub(from).setY(0).normalize().multiplyScalar(way);

const cameUp = (from: Vector3, foe: Vector3, way: number): Vector3 => foe.clone().add(stepToward(foe, from, way));

export const blowOf = (from: Vector3, foe: Vector3, { isGreat, foeCameUp }: LandedStrike): Blow => ({
  from,
  on: cameUp(from, foe, foeCameUp),
  isGreat,
});

const meetingPlace = ({ from, on }: Omit<Blow, "isGreat">): Vector3 => {
  const place = on.clone().add(stepToward(on, from, MEETS_BEFORE_FOE));
  place.y += MEETS_AT_HEIGHT;
  return place;
};

export const blowCue = (blow: Blow): WorldFxBlowCue => ({
  kind: "blow",
  position: meetingPlace(blow),
  isGreat: blow.isGreat,
});
