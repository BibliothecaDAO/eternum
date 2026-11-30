import "./army-relic-slots.css";

import type { RelicCollectOutcome } from "@bibliothecadao/eternum";
import { formatDuration, tierNumeral } from "@bibliothecadao/types";

import { relicMeaning } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudRanked } from "@/ui/design-system/kit/hud-elements";
import { type Rank, RELIC_WORDS } from "@/ui/design-system/kit/words";

import { type PickEffectBase } from "../pick-effect-format";
import { relicDuration, relicEffect, relicName, relicRankedName, type ArmyRelic } from "./relic-catalog";

export const RelicPay = ({
  relic,
  pickBase,
  secondsPerRank,
  carriedUnused,
}: {
  relic: ArmyRelic;
  pickBase: PickEffectBase;
  carriedUnused: boolean;
  secondsPerRank: number | undefined;
}) => {
  const duration =
    secondsPerRank !== undefined ? relicDuration(relic, { relic_seconds_per_rank: secondsPerRank }) : undefined;
  return (
    <span className="flex items-center gap-1.5" data-ruin-relic aria-label={RELIC_WORDS.guards(relicName(relic))}>
      <Icon name={relicMeaning(relic.kind)} size={20} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-center gap-1 text-hud-label text-hud-ink">
          <HudRanked words={relicRankedName(relic)} />
        </span>
        <span className="flex flex-wrap items-center gap-x-1.5 text-hud-label text-hud-muted">
          <span data-relic-effect>{relicEffect(relic, pickBase)}</span>
          {duration && (
            <>
              <span aria-hidden="true">·</span>
              <span data-relic-duration className="tabular-nums">
                {carriedUnused ? RELIC_WORDS.lastsOnceUsed(duration) : RELIC_WORDS.lasts(duration)}
              </span>
            </>
          )}
        </span>
      </span>
    </span>
  );
};

export const RelicOutcomeNote = ({
  relic,
  outcome,
  previousRank,
  resultRank,
  secondsLeft,
  secondsPerRank,
}: {
  relic: ArmyRelic;
  outcome: RelicCollectOutcome;
  previousRank: number;
  resultRank: number;
  secondsLeft: number;
  secondsPerRank: number | undefined;
}) => {
  const previous = () => tierNumeral(previousRank as Rank);
  const result = () => tierNumeral(resultRank as Rank);
  const lines = {
    Collected: () => RELIC_WORDS.previewCollected(RELIC_WORDS.kinds[relic.kind]),
    Merged: () => RELIC_WORDS.previewMerged(previous(), result()),
    Replaced: () => RELIC_WORDS.previewReplaced(previous(), result()),
    Discarded: () => RELIC_WORDS.previewDiscarded(previous()),
    ExtendedActive: () => RELIC_WORDS.previewExtended(previous()),
    ReplacedActive: () =>
      RELIC_WORDS.previewReplacedActive(previous(), result(), formatDuration(secondsLeft, { days: false })),
    DiscardedActive: () => RELIC_WORDS.previewDiscardedActive(previous()),
  } satisfies Record<RelicCollectOutcome, () => string>;
  const duration =
    outcome !== "Discarded" && outcome !== "DiscardedActive" && secondsPerRank !== undefined
      ? relicDuration({ kind: relic.kind, rank: resultRank }, { relic_seconds_per_rank: secondsPerRank })
      : undefined;
  const durationWord =
    outcome === "ExtendedActive"
      ? RELIC_WORDS.timeAdded
      : outcome === "ReplacedActive"
        ? RELIC_WORDS.lastsOnceUsed
        : RELIC_WORDS.lasts;
  return (
    <div className="relic-outcome-note" data-relic-outcome={outcome}>
      <Icon name={relicMeaning(relic.kind)} size={16} />
      <span>{lines[outcome]()}</span>
      {duration && (
        <>
          <span aria-hidden="true">·</span>
          <span data-relic-outcome-duration className="tabular-nums">
            {durationWord(duration)}
          </span>
        </>
      )}
    </div>
  );
};
