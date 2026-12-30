import { TroopType } from "@bibliothecadao/types";
import type { Vector3 } from "three";

import type { ClipTroopActor } from "../characters/clip-troops/clip-troop-actor";
import { TROOP_CLIPS } from "../characters/clip-troops/clip-troop-models";
import type { RiggedBeastActor } from "../structures/rigged-beasts";
import type { Fighter, Reach } from "./fight-choreography";
import { goHome, goToFoe, walkUpTo, type OwnPace } from "./walk-up";

export const troopReach = (category: TroopType): Reach => (category === TroopType.Archer ? "bow" : "melee");

export function clipTroopFighter(
  actor: ClipTroopActor,
  { category, walksUp, faces }: { category: TroopType; walksUp: OwnPace | undefined; faces: () => void },
  foe: Readonly<Vector3>,
): Fighter {
  const play = (clip: string, rate: number) => {
    actor.playOnce(clip);
    actor.setPlaybackRate(rate);
  };
  return {
    timing: () => ({
      reach: troopReach(category),
      walksUp: walkUpTo(actor.object.position, foe, walksUp),
      ...actor.fightTiming,
    }),
    faces,
    walkUp: (walk) => actor.walkInFight(walk, goToFoe),
    walkHome: (walk) => actor.walkInFight(walk, goHome),
    standAtHome: () => actor.standAtHome(),
    strike: play,
    strikeLands: () => actor.motion.meets(),
    struck: (isGreat) => actor.motion.struck(isGreat),
    flinch: (rate) => play(TROOP_CLIPS.blowTaken, rate),
    fall: ({ rate, from }) => {
      actor.fall(from);
      actor.setPlaybackRate(rate);
    },
  };
}

export function riggedBeastFighter(actor: RiggedBeastActor, reach: Reach, foe: Readonly<Vector3>): Fighter {
  return {
    timing: () => ({ reach, walksUp: walkUpTo(actor.position, foe, actor.ownPace), ...actor.fightTiming }),
    faces: () => actor.facesInFight(foe),
    walkUp: (walk) => actor.walkInFight(walk, goToFoe),
    walkHome: (walk) => actor.walkInFight(walk, goHome),
    standAtHome: () => actor.standAtHome(),
    strike: (clip, rate) =>
      actor.playAction("attack", { clip, rate, targetPosition: foe, forceRestart: true, returnToIdle: true }),
    strikeLands: () => actor.motion.meets(),
    struck: (isGreat) => actor.motion.struck(isGreat),
    flinch: (rate) => actor.playAction("hit", { rate, targetPosition: foe, forceRestart: true, returnToIdle: true }),
    fall: (fall) => actor.fall(fall, foe),
    fightOver: () => actor.leaveFight(),
  };
}
