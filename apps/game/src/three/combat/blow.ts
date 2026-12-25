import type { Vector3 } from "three";

import type { WorldFxBlowCue } from "../fx/world-fx-runtime";
import type { LandedStrike } from "./fight-choreography";
import { STEP_IN } from "./fight-motion";

export interface Blow {
  from: Vector3;
  on: Vector3;
  isGreat: boolean;
}

const MEETS_AT_HEIGHT = 0.5;
const MEETS_BEFORE_FOE = 0.35;

export const blowOf = (from: Vector3, foe: Vector3, { isGreat, foeStandsNear }: LandedStrike): Blow => {
  const towardStriker = from.clone().sub(foe).normalize();
  return { from, on: foe.clone().addScaledVector(towardStriker, foeStandsNear ? STEP_IN : 0), isGreat };
};

export const blowCue = ({ from, on, isGreat }: Blow, seed: number): WorldFxBlowCue => {
  const towardStriker = from.clone().sub(on).setY(0).normalize();
  const position = on.clone().addScaledVector(towardStriker, MEETS_BEFORE_FOE);
  position.y += MEETS_AT_HEIGHT;
  return { kind: "blow", position, foot: on.clone(), isGreat, seed };
};
