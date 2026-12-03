import "./army-relic-slots.css";

import { configManager, type RelicCollectOutcome } from "@bibliothecadao/eternum";
import { nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { formatDuration, formatShortDuration, tierNumeral } from "@bibliothecadao/types";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Account } from "starknet";

import { useGame } from "@/hooks/context/game-context";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { sendOnce, useInFlight } from "@/hooks/store/use-actions-in-flight";
import { useStreamedStoryEvents } from "@/hooks/store/use-story-events-store";
import { RELIC_KINDS, relicMeaning, type RelicKind } from "@/ui/design-system/domain-icon-meaning";
import { Icon } from "@/ui/design-system/icon";
import { HudButton, HudTier } from "@/ui/design-system/kit/hud-elements";
import { type Rank, RELIC_WORDS } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";

import { usePickEffectBase } from "../pick-effect-text";
import { useAccountItemCount } from "../value/shop-items";
import { HeldItemButton, useHeldItemCommands } from "../shop/held-item";
import { useShopOpener } from "../shop/shop-sheet";
import {
  ARMY_RELIC_MODELS,
  emptyRelicSlotCount,
  hasArmyRelics,
  readArmyRelics,
  relicFillPress,
  type ArmyRelicSlot,
} from "./army-relics";
import { relicCompactStat, relicDuration, relicEffect, relicName, relicSeconds } from "./relic-catalog";
import { playOnApplied } from "@/audio/sound-cues";

interface RelicCollectionMoment {
  id: string;
  kind: RelicKind;
  foundRank: number;
  previousRank: number;
  resultRank: number;
  outcome: RelicCollectOutcome;
}

const RANKS: readonly Rank[] = Array.from(
  { length: nativeRuleConstants.ATTRIBUTE_CAP },
  (_, index) => (index + 1) as Rank,
);
const MERGE_BEAT_2_MS = 350;
const MERGE_BEAT_3_MS = 800;
const MOMENT_DURATION_MS = 4_500;

export const ArmyRelicSlots = ({
  explorerId,
  ethereal,
  readOnly = false,
}: {
  explorerId: number;
  ethereal?: number;
  readOnly?: boolean;
}) => {
  const { setup, account } = useGame();
  const now = useCurrentBlockTimestamp();
  useNativeRevision(ARMY_RELIC_MODELS);
  const commands = useHeldItemCommands();
  const openShop = useShopOpener();
  const fillRelicsHeld = useAccountItemCount("FillRelics");
  const pickBase = usePickEffectBase(explorerId)();
  const switching = useInFlight("army", explorerId) !== undefined;
  const filling = useInFlight("relics", explorerId) !== undefined;
  const gameId = configManager.getActiveGameId();
  const relics = readArmyRelics(setup.store, gameId, explorerId, now);
  const rules = setup.store.get("SliceRules", { game_id: gameId });
  const moment = useRecentRelicCollection(explorerId);
  const mergeBeat = useMergeBeat(moment);
  const [selectedKind, setSelectedKind] = useState<RelicKind | null>(null);
  const [pressingKind, setPressingKind] = useState<RelicKind | null>(null);
  const [ladderOpen, setLadderOpen] = useState(false);

  useEffect(() => {
    if (!readOnly && moment) setSelectedKind(moment.kind);
  }, [moment, readOnly]);

  if (!relics) return null;

  const hasAnyRelics = hasArmyRelics(relics);
  if (readOnly && !hasAnyRelics) return null;

  const emptySlotCount = emptyRelicSlotCount(relics);
  const fillPress = readOnly ? null : relicFillPress(relics, commands, ethereal, fillRelicsHeld);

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
      .catch((error: unknown) => toast.failed(error, "Could not use the relic."));
  };

  const fillEmptySlots = () =>
    sendOnce("relics", explorerId, true, () =>
      setup.systemCalls.use_item({
        signer: account.account as unknown as Account,
        itemKind: "FillRelics",
        explorerId,
      }),
    )
      .then(playOnApplied("relic.chest"))
      .catch((error: unknown) => toast.failed(error, RELIC_WORDS.fillFailed));

  return (
    <section className="relic-dock" aria-label={RELIC_WORDS.title} data-army-relics>
      <div className="relic-dock__head">
        <span className="relic-dock__title">{RELIC_WORDS.title}</span>
        <span className="relic-dock__summary" data-relics-summary>
          {RELIC_WORDS.activeCount(relics.running.length, RELIC_KINDS.length)}
        </span>
      </div>
      <div className="relic-dock__grid" role="tablist" aria-label={RELIC_WORDS.title}>
        {relics.byKind.map((slot) => (
          <RelicSlotButton
            key={slot.kind}
            slot={slot}
            secondsPerRank={rules?.relic_seconds_per_rank}
            selected={selected !== null && slot.kind === selected.kind}
            mergeBeat={moment?.kind === slot.kind && moment.outcome === "Merged" ? mergeBeat : null}
            onSelect={() => {
              setSelectedKind((current) => (!hasAnyRelics && current === slot.kind ? null : slot.kind));
              setLadderOpen(false);
            }}
          />
        ))}
      </div>
      {fillPress && (
        <div className="relic-dock__fill">
          <HeldItemButton
            item="FillRelics"
            press={fillPress}
            kind="primary"
            disabled={switching || filling}
            busy={filling ? RELIC_WORDS.filling : undefined}
            onUse={fillEmptySlots}
            onShop={() => openShop?.()}
          >
            {RELIC_WORDS.fillEmpty(emptySlotCount, fillPress.held)}
          </HeldItemButton>
        </div>
      )}
      {!readOnly && moment && (
        <RelicCollectMoment
          moment={moment}
          mergeBeat={mergeBeat}
          secondsPerRank={rules?.relic_seconds_per_rank}
          canActivate={relics.byKind.some(
            (slot) => slot.kind === moment.kind && slot.carriedRank === moment.resultRank,
          )}
          switching={switching}
          onActivate={() => activate(moment.kind, moment.resultRank)}
        />
      )}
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
  mergeBeat,
  onSelect,
}: {
  slot: ArmyRelicSlot;
  secondsPerRank: number | undefined;
  selected: boolean;
  mergeBeat: 1 | 2 | 3 | null;
  onSelect: () => void;
}) => {
  const displayRank = slot.carriedRank || slot.active?.rank || 0;
  const empty = displayRank === 0;
  const kindLabel = RELIC_WORDS.kinds[slot.kind];
  const label =
    displayRank > 0 ? relicName({ kind: slot.kind, rank: displayRank }) : `${kindLabel} · ${RELIC_WORDS.empty}`;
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
      data-merge-beat={mergeBeat ?? undefined}
      className="ui-tab relic-slot"
      onClick={onSelect}
    >
      {mergeBeat === 2 && <span className="relic-slot__burst" aria-hidden="true" />}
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
          {RELIC_WORDS.empty}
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
  const kindLabel = RELIC_WORDS.kinds[slot.kind];
  const title = displayRank > 0 ? relicName({ kind: slot.kind, rank: displayRank }) : kindLabel;
  const carriedDuration =
    slot.carriedRank > 0 && secondsPerRank !== undefined
      ? RELIC_WORDS.lasts(
          relicDuration({ kind: slot.kind, rank: slot.carriedRank }, { relic_seconds_per_rank: secondsPerRank }),
        )
      : undefined;
  const effectText =
    displayRank === 0
      ? readOnly
        ? RELIC_WORDS.empty
        : RELIC_WORDS.mergeHint
      : slot.carriedRank > 0
        ? relicEffect({ kind: slot.kind, rank: slot.carriedRank }, pickBase)
        : relicEffect({ kind: slot.kind, rank: slot.active!.rank }, pickBase);
  const metaText =
    slot.carriedRank > 0
      ? carriedDuration
      : slot.active
        ? RELIC_WORDS.timeLeft(formatDuration(slot.active.secondsLeft, { days: false }))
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
              aria-label={RELIC_WORDS.tierInfoLabel(kindLabel)}
              aria-expanded={ladderOpen}
              onMouseEnter={() => {
                if (!ladderOpen) onToggleLadder();
              }}
              onClick={onToggleLadder}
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
              aria-label={`${RELIC_WORDS.switchOn} ${relicName({ kind: slot.kind, rank: slot.carriedRank })}`}
              onClick={onActivate}
            >
              {pressing ? RELIC_WORDS.switching : RELIC_WORDS.switchOn}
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
    <span className="relic-ladder__title">{RELIC_WORDS.tierLadderTitle(RELIC_WORDS.kinds[kind])}</span>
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
    <p className="relic-ladder__hint">{RELIC_WORDS.mergeHint}</p>
  </div>
);

const RelicCollectMoment = ({
  moment,
  mergeBeat,
  secondsPerRank,
  canActivate,
  switching,
  onActivate,
}: {
  moment: RelicCollectionMoment;
  mergeBeat: 1 | 2 | 3 | null;
  secondsPerRank: number | undefined;
  canActivate: boolean;
  switching: boolean;
  onActivate: () => void;
}) => {
  if (moment.outcome === "Merged") {
    const from = tierNumeral(moment.previousRank as Rank);
    const to = tierNumeral(moment.resultRank as Rank);
    const duration =
      secondsPerRank !== undefined
        ? RELIC_WORDS.lasts(
            relicDuration({ kind: moment.kind, rank: moment.resultRank }, { relic_seconds_per_rank: secondsPerRank }),
          )
        : undefined;
    return (
      <div className="relic-moment" data-relic-collect-badge="Merged" data-merge-beat={mergeBeat ?? 3}>
        <div className="relic-moment__body">
          <div className="relic-moment__headline">
            <HudTier tier={(mergeBeat === 1 ? moment.previousRank : moment.resultRank) as Rank} size="line" />
            <span>{RELIC_WORDS.mergedCallout(from, to)}</span>
          </div>
          <span className="relic-moment__jump">
            {[
              `${relicCompactStat({ kind: moment.kind, rank: moment.previousRank })} → ${relicCompactStat({
                kind: moment.kind,
                rank: moment.resultRank,
              })}`,
              duration,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {canActivate && (
          <HudButton kind="primary" size="sm" disabled={switching} onClick={onActivate}>
            {RELIC_WORDS.switchOn}
          </HudButton>
        )}
      </div>
    );
  }
  const fromTier = () => tierNumeral(moment.previousRank as Rank);
  const toTier = () => tierNumeral(moment.resultRank as Rank);
  const badges = {
    Collected: () => RELIC_WORDS.outcomeCollected,
    Replaced: () => RELIC_WORDS.outcomeReplaced(fromTier(), toTier()),
    Discarded: () => RELIC_WORDS.outcomeDiscarded,
    ExtendedActive: () => RELIC_WORDS.outcomeExtended,
    ReplacedActive: () => RELIC_WORDS.outcomeReplacedActive(fromTier(), toTier()),
    DiscardedActive: () => RELIC_WORDS.outcomeDiscardedActive,
  } satisfies Record<Exclude<RelicCollectOutcome, "Merged">, () => string>;
  return (
    <div className="relic-moment" data-relic-collect-badge={moment.outcome}>
      <span>{`${RELIC_WORDS.kinds[moment.kind]} · ${badges[moment.outcome]()}`}</span>
    </div>
  );
};

const parseEnumVariant = (value: unknown): string | null => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const [key] = Object.keys(value as Record<string, unknown>);
    return key ?? null;
  }
  return null;
};

const useRecentRelicCollection = (explorerId: number): RelicCollectionMoment | null => {
  const events = useStreamedStoryEvents("RelicCollected");
  const seenRef = useRef<Set<string> | null>(null);
  const [active, setActive] = useState<RelicCollectionMoment | null>(null);

  const matching = useMemo(
    () =>
      events.filter((event) => {
        const id = event.storyPayload.explorer_id;
        return id !== undefined && id !== null && Number(id) === explorerId;
      }),
    [events, explorerId],
  );

  useEffect(() => {
    if (seenRef.current === null) {
      seenRef.current = new Set(matching.map((event) => event.event_id));
      return;
    }
    const fresh = matching.find((event) => !seenRef.current!.has(event.event_id));
    if (!fresh) return;
    seenRef.current.add(fresh.event_id);
    const kind = parseEnumVariant(fresh.storyPayload.kind) as RelicKind | null;
    const outcome = parseEnumVariant(fresh.storyPayload.outcome) as RelicCollectOutcome | null;
    if (!kind || !outcome || !RELIC_KINDS.includes(kind)) return;
    const next: RelicCollectionMoment = {
      id: fresh.event_id,
      kind,
      foundRank: Number(fresh.storyPayload.found_rank ?? 0),
      previousRank: Number(fresh.storyPayload.previous_rank ?? 0),
      resultRank: Number(fresh.storyPayload.result_rank ?? 0),
      outcome,
    };
    setActive(next);
  }, [matching]);

  useEffect(() => {
    if (!active) return;
    const clear = window.setTimeout(
      () => setActive((current) => (current?.id === active.id ? null : current)),
      MOMENT_DURATION_MS,
    );
    return () => window.clearTimeout(clear);
  }, [active]);

  return active;
};

const useMergeBeat = (moment: RelicCollectionMoment | null): 1 | 2 | 3 | null => {
  const [beat, setBeat] = useState<1 | 2 | 3 | null>(null);
  useEffect(() => {
    if (!moment || moment.outcome !== "Merged") {
      setBeat(null);
      return;
    }
    setBeat(1);
    const beat2 = window.setTimeout(() => setBeat(2), MERGE_BEAT_2_MS);
    const beat3 = window.setTimeout(() => setBeat(3), MERGE_BEAT_3_MS);
    return () => {
      window.clearTimeout(beat2);
      window.clearTimeout(beat3);
    };
  }, [moment]);
  return beat;
};
