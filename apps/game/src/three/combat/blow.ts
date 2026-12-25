import type { Vector3 } from "three";

import type { WorldFxArrowCue, WorldFxBlowCue } from "../fx/world-fx-runtime";
import type { LandedStrike, LoosedArrow } from "./fight-choreography";

export interface Blow {
  from: Vector3;
  on: Vector3;
  isGreat: boolean;
}

export interface Shot extends Omit<Blow, "isGreat"> {
  seconds: number;
}

const LOOSED_AT_HEIGHT = 0.62;
const LOOSED_BEFORE_ARCHER = 0.3;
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

export const shotOf = (from: Vector3, foe: Vector3, { foeCameUp, arrowSeconds }: LoosedArrow): Shot => ({
  from,
  on: cameUp(from, foe, foeCameUp),
  seconds: arrowSeconds,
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

export const arrowCue = (shot: Shot): WorldFxArrowCue => {
  const position = shot.from.clone().add(stepToward(shot.from, shot.on, LOOSED_BEFORE_ARCHER));
  position.y += LOOSED_AT_HEIGHT;
  return { kind: "arrow", position, to: meetingPlace(shot), seconds: shot.seconds };
};
