import { TroopType } from "@bibliothecadao/types";
import type { Vector3 } from "three";

import type { ClipTroopActor } from "../characters/clip-troops/clip-troop-actor";
import { TROOP_CLIPS } from "../characters/clip-troops/clip-troop-models";
import type { RiggedBeastActor } from "../structures/rigged-beasts";
import { worldYawBetween } from "../utils/unit-facing";
import type { Fighter, Reach } from "./fight-choreography";

export const troopReach = (category: TroopType): Reach => (category === TroopType.Archer ? "ranged" : "melee");

export function clipTroopFighter(actor: ClipTroopActor, category: TroopType, foe: Readonly<Vector3>): Fighter {
  const face = () => {
    const { position, rotation } = actor.object;
    rotation.set(0, worldYawBetween(position, foe, rotation.y), 0);
  };
  const play = (clip: string, rate: number) => {
    face();
    actor.playOnce(clip);
    actor.setPlaybackRate(rate);
  };
  return {
    timing: { reach: troopReach(category), ...actor.fightTiming },
    strike: (clip, rate, blowIn) => {
      play(clip, rate);
      if (troopReach(category) === "melee") actor.motion.stepIn(blowIn);
    },
    struck: (isGreat) => actor.motion.struck(isGreat),
    flinch: (rate) => play(TROOP_CLIPS.blowTaken, rate),
    fall: (rate) => {
      face();
      actor.fall();
      actor.setPlaybackRate(rate);
    },
  };
}

export function riggedBeastFighter(actor: RiggedBeastActor, reach: Reach, foe: Readonly<Vector3>): Fighter {
  return {
    timing: { reach, ...actor.fightTiming },
    strike: (clip, rate, blowIn) => {
      actor.playAction("attack", { clip, rate, targetPosition: foe, forceRestart: true, returnToIdle: true });
      if (reach === "melee") actor.motion.stepIn(blowIn);
    },
    struck: (isGreat) => actor.motion.struck(isGreat),
    flinch: (rate) => actor.playAction("hit", { rate, targetPosition: foe, forceRestart: true, returnToIdle: true }),
    fall: (rate) => actor.fall(rate, foe),
  };
}
