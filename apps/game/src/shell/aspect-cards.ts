import type { HeraldAspectRace } from "@bibliothecadao/eternum/game-sync";
import { aspects, type AspectId } from "@bibliothecadao/types";

import type { RaceTowerEntry } from "@/three/race/aspect-race-world";
import { altarFill, type AspectCardData } from "@/ui/features/frontier/aspect/aspect-status-model";
import { facesInForce } from "@/ui/features/frontier/day/boon-face";

import type { AspectRaceStanding } from "./season";

interface AspectCardsInput {
  byAspect: Readonly<Record<AspectId, AspectRaceStanding>>;
  finishHeight: number;
  ownAspect: AspectId | null;
  race: HeraldAspectRace;
  dayTurning: boolean;
}

export const raceTowersOf = (
  byAspect: AspectCardsInput["byAspect"],
  { running, ownAspect }: { running: boolean; ownAspect: AspectId | null },
): RaceTowerEntry[] =>
  aspects.map(({ id }) => ({
    aspectId: id,
    height: byAspect[id].height,
    finished: byAspect[id].finished,
    toCome: running ? (id === ownAspect ? "own" : "others") : null,
  }));

export const aspectCardsOf = ({
  byAspect,
  finishHeight,
  ownAspect,
  race,
  dayTurning,
}: AspectCardsInput): AspectCardData[] =>
  aspects.map(({ id }) => ({
    aspectId: id,
    height: byAspect[id].height,
    finishHeight,
    members: byAspect[id].members,
    own: ownAspect === id,
    altar: race.altars && race.altar_threshold ? altarFill(race.altars[id], race.altar_threshold) : null,
    effects: effectsOf(race, id, dayTurning),
  }));

const effectsOf = (race: HeraldAspectRace, aspect: AspectId, dayTurning: boolean): AspectCardData["effects"] => {
  if (!race.boons) return [];
  return dayTurning ? null : facesInForce(race.boons[aspect]);
};
