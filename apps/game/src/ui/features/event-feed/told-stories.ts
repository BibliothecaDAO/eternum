import { useGame } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { playerAspectOf, usePlayerAspects } from "@/hooks/use-player-aspect";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { useSealHolders } from "@/hooks/use-seal-holder";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { feltEquals } from "@bibliothecadao/eternum/game-client";
import { asRanked, type AspectId, type RankedWords } from "@bibliothecadao/types";

import { involvesPlayer } from "./event-stories";
import { readFeedStory, type ToldReading } from "./feed-reading";
import { type StoryOpener, useStoryOpeners } from "./story-feed-row";
import { useSiteBeasts } from "./use-site-beast";

export type ToldPart =
  | string
  | { name: string; aspect: AspectId | null; mine: boolean }
  | { picture: IconMeaning }
  | { rank: number }
  | { seal: true };

export interface ToldStory {
  story: ProcessedStoryEvent;
  parts: readonly ToldPart[];
  outcome: ToldReading["outcome"];
  own: boolean;
  reward: ToldReading["reward"];
  open: StoryOpener;
}

type Reading = ReturnType<typeof readFeedStory>;

interface Cast {
  name: (address: string, place?: "first" | "later") => Extract<ToldPart, { name: string }>;
  beasts: ReturnType<typeof useSiteBeasts>;
  sealed: ReadonlySet<string>;
}

export const useToldStories = (
  stories: readonly ProcessedStoryEvent[],
  { toSelf = false }: { toSelf?: boolean } = {},
): readonly ToldStory[] => {
  const {
    setup: { store },
  } = useGame();
  const player = useAccountStore((state) => state.account?.address ?? null);
  const readings = stories.map((story) => readFeedStory(story, store));
  const openers = useStoryOpeners(stories);
  const cast = useCast(readings, player, toSelf);
  return stories.map((story, index) => {
    const reading = readings[index]!;
    return {
      story,
      parts: "words" in reading ? inOwnWords(reading, cast) : inOurWords(reading, cast),
      outcome: "words" in reading ? undefined : outcomeToPlayer(reading, player),
      own: involvesPlayer(story, player),
      reward: "words" in reading ? undefined : reading.reward,
      open: openers[index]!,
    };
  });
};

const useCast = (readings: readonly Reading[], player: string | null, toSelf: boolean): Cast => {
  const names = usePlayerNames();
  const aspects = usePlayerAspects();
  const objects = readings.flatMap((reading) => ("object" in reading && reading.object ? [reading.object] : []));
  const beasts = useSiteBeasts([...new Set(objects.flatMap((object) => ("site" in object ? [object.site] : [])))]);
  const sealed = useSealHolders([...new Set(objects.flatMap((object) => ("player" in object ? [object.player] : [])))]);
  return {
    name: (address, place = "first") => {
      const aspect = playerAspectOf(aspects, address);
      const mine = player !== null && feltEquals(address, player);
      if (!mine || !toSelf) return { name: names.text(address), aspect, mine };
      return { name: place === "first" ? words.you : words.headline.you, aspect, mine };
    },
    beasts,
    sealed,
  };
};

const rankedParts = (words: RankedWords | string): ToldPart[] => [...asRanked(words)];

const pictured = (picture: IconMeaning | undefined): ToldPart[] => (picture ? [{ picture }] : []);

const objectParts = (object: NonNullable<ToldReading["object"]>, { name, beasts, sealed }: Cast): ToldPart[] => {
  if ("player" in object)
    return [
      ...pictured(object.icon),
      name(object.player, "later"),
      ...(sealed.has(object.player) ? [" ", { seal: true } as const] : []),
    ];
  if ("site" in object) {
    const guard = beasts.get(object.site);
    return [...pictured(guard?.icon), guard?.name ?? object.name];
  }
  return [...pictured(object.icon), ...rankedParts(object.name)];
};

const inOurWords = ({ actor, verb, object }: ToldReading, cast: Cast): ToldPart[] => [
  cast.name(actor),
  ` ${verb}`,
  ...(object ? [" ", ...objectParts(object, cast)] : []),
];

const TO_THE_DEFENDER = { good: "bad", bad: "good", neutral: "good" } as const;

const outcomeToPlayer = ({ actor, object, outcome }: ToldReading, player: string | null): ToldReading["outcome"] => {
  if (outcome === undefined) return undefined;
  if (player !== null && feltEquals(actor, player)) return outcome;
  const attacksPlayer =
    player !== null && object !== undefined && "player" in object && feltEquals(object.player, player);
  return { ...outcome, tone: attacksPlayer ? TO_THE_DEFENDER[outcome.tone] : "neutral" };
};

const inOwnWords = ({ actor, words, named }: Exclude<Reading, ToldReading>, { name }: Cast): ToldPart[] => {
  if (actor === undefined) return rankedParts(words);
  const who = name(actor);
  if (!named || typeof words !== "string") return [who, " · ", ...rankedParts(words)];
  const end = named.at + named.length;
  return [words.slice(0, named.at), { ...who, name: words.slice(named.at, end) }, words.slice(end)];
};
