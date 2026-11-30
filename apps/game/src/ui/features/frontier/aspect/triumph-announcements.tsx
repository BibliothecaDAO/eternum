import "./triumph-announcements.css";

import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { triggerTriumphTroopVfx } from "@/three/effects/triumph-troop-vfx";
import { aspectVariables } from "@/tokens";
import { AspectMark } from "@/ui/design-system/aspect-mark";
import { Icon } from "@/ui/design-system/icon";
import { TRIUMPH_WORDS } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { aspectName } from "@bibliothecadao/types";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import { TRIUMPH_ICONS } from "./aspect-status-model";
import { readTriumphLiveState, type TriumphEntry } from "./triumph-state";

const TRIUMPH_BANNER_MS = 5_000;

interface TriumphBannerState {
  phase: "active" | "scheduled";
  entry: TriumphEntry;
}

const entryKey = (gameId: number, phase: "active" | "scheduled", entry: TriumphEntry) =>
  `${gameId}:${phase}:${entry.aspectId}:${entry.stage}:${entry.dayIndex}`;

export const TriumphAnnouncements = ({
  realm,
  rules,
}: {
  realm: NativeRows["Structure"] | null;
  rules: ExpeditionRules;
}) => {
  const { setup } = useGame();
  const now = useNowSeconds();
  useNativeRevision(TRIUMPH_MODELS);
  const [banner, setBanner] = useState<TriumphBannerState | null>(null);
  const primedGameRef = useRef<number | null>(null);
  const seenScheduledRef = useRef<Set<string>>(new Set());
  const seenActiveRef = useRef<Set<string>>(new Set());

  const state = realm ? readTriumphLiveState(setup.store, realm.game_id, realm, rules, now) : null;

  useEffect(() => {
    if (!realm || !state || state.todayIndex === null) return;
    const gameId = realm.game_id;
    if (primedGameRef.current !== gameId) {
      primedGameRef.current = gameId;
      seenScheduledRef.current = new Set(state.allScheduled.map((entry) => entryKey(gameId, "scheduled", entry)));
      seenActiveRef.current = new Set();
    }

    for (const entry of state.allScheduled) {
      const key = entryKey(gameId, "scheduled", entry);
      if (seenScheduledRef.current.has(key)) continue;
      seenScheduledRef.current.add(key);
      toast.info(TRIUMPH_WORDS.stageFeedTitle(aspectName(entry.aspectId), entry.stage, entry.name), {
        id: `triumph-scheduled-${key}`,
        description: TRIUMPH_WORDS.stageFeedDetail(entry.rule),
      });
      if (entry.aspectId === state.ownAspect) {
        setBanner({ phase: "scheduled", entry });
      }
    }

    for (const entry of state.activeOwn) {
      const key = entryKey(gameId, "active", entry);
      if (seenActiveRef.current.has(key)) continue;
      seenActiveRef.current.add(key);
      toast.success(TRIUMPH_WORDS.activeFeedTitle(entry.name), {
        id: `triumph-active-${key}`,
        description: TRIUMPH_WORDS.activeFeedDetail(entry.rule, entry.timeLeft),
      });
      setBanner({ phase: "active", entry });
      triggerTriumphTroopVfx(entry.aspectId);
    }
  }, [realm, state]);

  useEffect(() => {
    if (!banner) return;
    const timer = setTimeout(() => setBanner(null), TRIUMPH_BANNER_MS);
    return () => clearTimeout(timer);
  }, [banner]);

  if (!banner) return null;
  const { phase, entry } = banner;
  const kicker = phase === "active" ? TRIUMPH_WORDS.activeBannerKicker : TRIUMPH_WORDS.stageReachedKicker(entry.stage);
  const timing =
    phase === "active"
      ? entry.timeLeft
        ? TRIUMPH_WORDS.activeLeft(entry.timeLeft)
        : TRIUMPH_WORDS.activeToday
      : TRIUMPH_WORDS.startsTomorrow;

  return (
    <button
      type="button"
      role="status"
      className="ui-panel triumph-banner"
      data-triumph-banner={phase}
      style={aspectVariables(entry.aspectId) as CSSProperties}
      onClick={() => setBanner(null)}
    >
      <span className="triumph-banner__crest" aria-hidden="true">
        <AspectMark aspect={entry.aspectId} size={28} decorative />
      </span>
      <span className="triumph-banner__body">
        <span className="triumph-banner__kicker">
          <Icon name={TRIUMPH_ICONS[entry.stage]} size={13} />
          {kicker}
        </span>
        <b className="triumph-banner__title">{entry.name}</b>
        <span className="triumph-banner__detail">
          {entry.rule} · <span>{timing}</span>
        </span>
      </span>
    </button>
  );
};
