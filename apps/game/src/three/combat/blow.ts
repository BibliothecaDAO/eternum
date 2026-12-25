import type { Vector3 } from "three";

import type { WorldFxBlowCue } from "../fx/world-fx-runtime";

export interface Blow {
  from: Vector3;
  on: Vector3;
  isGreat: boolean;
}

const MEETS_AT_HEIGHT = 0.5;
const MEETS_BEFORE_FOE = 0.35;

export const blowCue = ({ from, on, isGreat }: Blow, seed: number): WorldFxBlowCue => {
  const towardStriker = from.clone().sub(on).setY(0).normalize();
  const position = on.clone().addScaledVector(towardStriker, MEETS_BEFORE_FOE);
  position.y += MEETS_AT_HEIGHT;
  return { kind: "blow", position, foot: on.clone(), isGreat, seed };
};
