import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useInFlight } from "@/hooks/store/use-actions-in-flight";
import { fishInPondOf, keepWaitingFish } from "@/sync/pond-fishing";
import {
  type CaughtFish,
  fishRoomsOf,
  fishShare,
  type PlaceRules,
  type RealmBoard,
  secondsBeforeBite,
  type StandingPlot,
  waitingCatch,
} from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { BuildingType, fishOfKind, type HexPosition } from "@bibliothecadao/types";
import { useState } from "react";

import type { CardFish, CardFishing } from "./building-screen";

export const useFishing = (
  store: NativeFactStore,
  realm: NativeRows["Structure"],
  place: StandingPlot,
  { rules, board }: { rules: PlaceRules; board: RealmBoard },
): CardFishing | undefined => {
  const isPond = place.category === BuildingType.Pond && rules.fishStrengths.length > 0;
  const at = `${place.col}:${place.row}`;
  const now = useNowSeconds(isPond);
  const busy = useInFlight("fish", safeInteger(realm.entity_id)) !== undefined;
  const [landed, setLanded] = useState<{ at: string; fish: CaughtFish } | null>(null);
  if (!isPond) return undefined;
  const waiting = waitingCatch({ store, realm });
  const caught = waiting ?? (landed?.at === at ? landed.fish : undefined);
  const cast = async () => {
    setLanded(null);
    const fish = await fishInPondOf(realm, place);
    if (fish) setLanded({ at, fish });
  };
  return {
    busy,
    wait: secondsBeforeBite({ store, realm }, now),
    caught: caught && fishOnCard(rules, board, place, caught),
    fish: () => void cast(),
    choice: waiting && lakeChoices(rules, board, place, (pond, room) => void keepWaitingFish(realm, pond, room)),
  };
};

export const lakeChoices = (
  rules: PlaceRules,
  board: RealmBoard,
  place: StandingPlot,
  keep: (pond: HexPosition, room: number) => void,
) =>
  fishRoomsOf(rules, board, place)
    .map(({ pond, room, fish }) => ({
      pond,
      fish: fish && fishOnCard(rules, board, place, fish),
      keep: () => keep(pond, room),
    }))
    .sort(
      (a, b) =>
        (a.fish?.shareBps ?? -1) - (b.fish?.shareBps ?? -1) || a.pond.row - b.pond.row || a.pond.col - b.pond.col,
    );

export const fishOnCard = (rules: PlaceRules, board: RealmBoard, place: StandingPlot, fish: CaughtFish): CardFish => ({
  name: fishOfKind(fish.species).name,
  size: fish.size,
  shimmer: fish.shimmer,
  shareBps: fishShare(rules, board, place, fish),
});
