import "./army-relic-slots.css";

import { configManager } from "@bibliothecadao/eternum";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { formatDuration, formatShortDuration } from "@bibliothecadao/types";
import { useState } from "react";
import type { Account } from "starknet";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { RELIC_KINDS, relicMeaning, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudTier } from "@/ui/design-system/kit/hud-elements";
import { words, type Rank } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import { usePickEffectBase } from "../pick-effect-text";
import { ARMY_RELIC_MODELS, hasArmyRelics, readArmyRelics, type ArmyRelicSlot } from "./army-relics";
import { relicCompactStat, relicDuration, relicEffect, relicName, relicSeconds } from "./relic-catalog";
import { playOnApplied, withSelectSound } from "@/audio/sound-cues";

const RANKS: readonly Rank[] = Array.from(
  { length: nativeRuleConstants.ATTRIBUTE_CAP },
  (_, index) => (index + 1) as Rank,
);

export const ArmyRelicSlots = ({ explorerId, readOnly = false }: { explorerId: number; readOnly?: boolean }) => {
  const { setup, account } = useGame();
  const now = useCurrentBlockTimestamp();
  useNativeRevision(ARMY_RELIC_MODELS);
  const pickBase = usePickEffectBase(explorerId)();
  const switching = useInFlight("army", explorerId) !== undefined;
  const gameId = configManager.getActiveGameId();
  const relics = readArmyRelics(setup.store, gameId, explorerId, now);
  const rules = setup.store.get("SliceRules", { game_id: gameId });
  const [selectedKind, setSelectedKind] = useState<RelicKind | null>(null);
  const [pressingKind, setPressingKind] = useState<RelicKind | null>(null);
  const [ladderOpen, setLadderOpen] = useState(false);

  if (!relics) return null;

  const hasAnyRelics = hasArmyRelics(relics);
  if (readOnly && !hasAnyRelics) return null;

  const fallbackKind =
    relics.byKind.find((slot) => slot.carriedRank > 0)?.kind ??
    relics.byKind.find((slot) => slot.active !== null)?.kind ??
    null;
  const activeKind = selectedKind ?? fallbackKind;
  const selected = activeKind ? (relics.byKind.find((slot) => slot.kind === activeKind) ?? null) : null;

  const activate = (kind: RelicKind, rank: number) => {
    setPressingKind(kind);
    return sendOnce("army", explorerId, { order: "use" }, () =>
      setup.systemCalls.apply_relic({
        signer: account.account as unknown as Account,
        entity_id: explorerId,
        kind,
        expected_rank: rank,
      }),
    )
      .then(playOnApplied("relic.chest"))
      .catch((error: unknown) => toast.failed(error, words.relic.useFailed));
  };

  return (
    <section className="relic-dock" aria-label={words.relic.title} data-army-relics>
      <div className="relic-dock__head">
        <span className="relic-dock__title">{words.relic.title}</span>
        <span className="relic-dock__summary" data-relics-summary>
          {words.relic.activeCount(relics.running.length, RELIC_KINDS.length)}
        </span>
      </div>
      <div className="relic-dock__grid" role="tablist" aria-label={words.relic.title}>
        {relics.byKind.map((slot) => (
          <RelicSlotButton
            key={slot.kind}
            slot={slot}
            secondsPerRank={rules?.relic_seconds_per_rank}
            selected={selected !== null && slot.kind === selected.kind}
            onSelect={() => {
              setSelectedKind((current) => (!hasAnyRelics && current === slot.kind ? null : slot.kind));
              setLadderOpen(false);
            }}
          />
        ))}
      </div>
      {selected && (
        <RelicActionTray
          slot={selected}
          pickBase={pickBase}
          secondsPerRank={rules?.relic_seconds_per_rank}
          readOnly={readOnly}
          switching={switching}
          pressing={switching && pressingKind === selected.kind}
          ladderOpen={ladderOpen}
          onToggleLadder={() => setLadderOpen((open) => !open)}
          onCloseLadder={() => setLadderOpen(false)}
          onActivate={() => activate(selected.kind, selected.carriedRank)}
        />
      )}
    </section>
  );
};

const RelicSlotButton = ({
  slot,
  secondsPerRank,
  selected,
  onSelect,
}: {
  slot: ArmyRelicSlot;
  secondsPerRank: number | undefined;
  selected: boolean;
  onSelect: () => void;
}) => {
  const displayRank = slot.carriedRank || slot.active?.rank || 0;
  const empty = displayRank === 0;
  const kindLabel = words.relic.kinds[slot.kind];
  const label =
    displayRank > 0 ? relicName({ kind: slot.kind, rank: displayRank }) : `${kindLabel} · ${words.relic.empty}`;
  const carriedDuration =
    !slot.active && slot.carriedRank > 0 && secondsPerRank !== undefined
      ? formatShortDuration(
          relicSeconds({ kind: slot.kind, rank: slot.carriedRank }, { relic_seconds_per_rank: secondsPerRank }),
        )
      : undefined;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={label}
      data-relic-slot={slot.kind}
      data-empty={empty ? "true" : undefined}
      data-active={slot.active ? "true" : undefined}
      data-selected={selected ? "true" : undefined}
      className="ui-tab relic-slot"
      onClick={withSelectSound(onSelect)}
    >
      <span className="relic-slot__head">
        <span className="relic-slot__art">
          <Icon name={relicMeaning(slot.kind)} size={22} />
        </span>
        {displayRank > 0 && (
          <span className="relic-slot__tier">
            <HudTier tier={displayRank as Rank} size="line" />
          </span>
        )}
      </span>
      <span className="relic-slot__name">{kindLabel}</span>
      {slot.active ? (
        <span className="relic-slot__timer" data-relic-running={slot.kind}>
          {formatShortDuration(slot.active.secondsLeft)}
        </span>
      ) : carriedDuration ? (
        <span className="relic-slot__duration" data-relic-carried-duration={slot.kind}>
          {carriedDuration}
        </span>
      ) : empty ? (
        <span className="relic-slot__duration" data-relic-empty-duration="">
          {words.relic.empty}
        </span>
      ) : null}
    </button>
  );
};

const RelicActionTray = ({
  slot,
  pickBase,
  secondsPerRank,
  readOnly,
  switching,
  pressing,
  ladderOpen,
  onToggleLadder,
  onCloseLadder,
  onActivate,
}: {
  slot: ArmyRelicSlot;
  pickBase: ReturnType<ReturnType<typeof usePickEffectBase>>;
  secondsPerRank: number | undefined;
  readOnly: boolean;
  switching: boolean;
  pressing: boolean;
  ladderOpen: boolean;
  onToggleLadder: () => void;
  onCloseLadder: () => void;
  onActivate: () => void;
}) => {
  const displayRank = slot.carriedRank || slot.active?.rank || 0;
  const kindLabel = words.relic.kinds[slot.kind];
  const title = displayRank > 0 ? relicName({ kind: slot.kind, rank: displayRank }) : kindLabel;
  const carriedDuration =
    slot.carriedRank > 0 && secondsPerRank !== undefined
      ? words.relic.lasts(
          relicDuration({ kind: slot.kind, rank: slot.carriedRank }, { relic_seconds_per_rank: secondsPerRank }),
        )
      : undefined;
  const effectText =
    displayRank === 0
      ? readOnly
        ? words.relic.empty
        : words.relic.mergeHint
      : slot.carriedRank > 0
        ? relicEffect({ kind: slot.kind, rank: slot.carriedRank }, pickBase)
        : relicEffect({ kind: slot.kind, rank: slot.active!.rank }, pickBase);
  const metaText =
    slot.carriedRank > 0
      ? carriedDuration
      : slot.active
        ? words.relic.timeLeft(formatDuration(slot.active.secondsLeft, { days: false }))
        : undefined;

  return (
    <div className="relic-tray" data-relic-tray={slot.kind}>
      <div className="relic-tray__head">
        <div className="relic-tray__title">
          <Icon name={relicMeaning(slot.kind)} size={20} />
          <span className="relic-tray__name">{title}</span>
          {displayRank > 0 && <HudTier tier={displayRank as Rank} size="line" />}
        </div>
        <div className="relic-tray__actions">
          <div className="relic-tray__ladder-wrap" onMouseLeave={onCloseLadder}>
            <button
              type="button"
              className="relic-tray__ladder-btn"
              aria-label={words.relic.tierInfoLabel(kindLabel)}
              aria-expanded={ladderOpen}
              onMouseEnter={() => {
                if (!ladderOpen) onToggleLadder();
              }}
              onClick={withSelectSound(onToggleLadder)}
            >
              i
            </button>
            {ladderOpen && (
              <RelicTierLadder kind={slot.kind} currentRank={displayRank} secondsPerRank={secondsPerRank} />
            )}
          </div>
          {!readOnly && slot.carriedRank > 0 && (
            <HudButton
              kind="primary"
              size="sm"
              disabled={switching}
              aria-label={`${words.relic.switchOn} ${relicName({ kind: slot.kind, rank: slot.carriedRank })}`}
              onClick={onActivate}
            >
              {pressing ? words.relic.switching : words.relic.switchOn}
            </HudButton>
          )}
        </div>
      </div>
      <div className="relic-tray__detail">
        <span className="relic-tray__effect">{effectText}</span>
        {metaText && (
          <span className="relic-tray__meta" data-active={slot.active && slot.carriedRank === 0 ? "true" : undefined}>
            {metaText}
          </span>
        )}
      </div>
    </div>
  );
};

const RelicTierLadder = ({
  kind,
  currentRank,
  secondsPerRank,
}: {
  kind: RelicKind;
  currentRank: number;
  secondsPerRank: number | undefined;
}) => (
  <div className="relic-ladder" role="tooltip" data-relic-ladder={kind}>
    <span className="relic-ladder__title">{words.relic.tierLadderTitle(words.relic.kinds[kind])}</span>
    {RANKS.map((rank) => (
      <div key={rank} className="relic-ladder__row" data-current={rank === currentRank ? "true" : undefined}>
        <HudTier tier={rank} size="line" />
        <span>{relicCompactStat({ kind, rank })}</span>
        {secondsPerRank !== undefined && (
          <span className="relic-ladder__duration tabular-nums">
            {relicDuration({ kind, rank }, { relic_seconds_per_rank: secondsPerRank })}
          </span>
        )}
      </div>
    ))}
    <p className="relic-ladder__hint">{words.relic.mergeHint}</p>
  </div>
);
