import "./army-relic-slots.css";

import type { RelicCollectOutcome } from "@bibliothecadao/eternum";
import { tierNumeral } from "@bibliothecadao/types";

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
}: {
  relic: ArmyRelic;
  pickBase: PickEffectBase;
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
                {RELIC_WORDS.lasts(duration)}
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
  secondsPerRank,
}: {
  relic: ArmyRelic;
  outcome: RelicCollectOutcome;
  previousRank: number;
  resultRank: number;
  secondsPerRank: number | undefined;
}) => {
  const line =
    outcome === "Collected"
      ? RELIC_WORDS.previewCollected(RELIC_WORDS.kinds[relic.kind])
      : outcome === "Merged"
        ? RELIC_WORDS.previewMerged(tierNumeral(previousRank as Rank), tierNumeral(resultRank as Rank))
        : outcome === "Replaced"
          ? RELIC_WORDS.previewReplaced(tierNumeral(previousRank as Rank), tierNumeral(resultRank as Rank))
          : RELIC_WORDS.previewDiscarded(tierNumeral(previousRank as Rank));
  const duration =
    outcome !== "Discarded" && secondsPerRank !== undefined
      ? relicDuration({ kind: relic.kind, rank: resultRank }, { relic_seconds_per_rank: secondsPerRank })
      : undefined;
  return (
    <div className="relic-outcome-note" data-relic-outcome={outcome}>
      <Icon name={relicMeaning(relic.kind)} size={16} />
      <span>{line}</span>
      {duration && (
        <>
          <span aria-hidden="true">·</span>
          <span data-relic-outcome-duration className="tabular-nums">
            {RELIC_WORDS.lasts(duration)}
          </span>
        </>
      )}
    </div>
  );
};
