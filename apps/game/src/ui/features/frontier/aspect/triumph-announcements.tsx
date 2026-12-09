import "./triumph-announcements.css";

import { useGame } from "@/hooks/context/game-context";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { triggerTriumphTroopVfx } from "@/three/effects/triumph-troop-vfx";
import { HudQuestLine, HudQuestClose, HudQuestPanel } from "@/ui/design-system/kit/quest-panel";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { aspectName } from "@bibliothecadao/types";
import { useEffect, useRef, useState } from "react";

import { TRIUMPH_ICONS } from "./aspect-status-model";
import { resolveAspectEmissary } from "../tutorial/aspect-emissaries";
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
  layout,
}: {
  realm: NativeRows["Structure"] | null;
  rules: ExpeditionRules;
  layout: "desktop" | "phone";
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
      toast.info(words.triumph.stageFeedTitle(aspectName(entry.aspectId), entry.stage, entry.name), {
        id: `triumph-scheduled-${key}`,
        description: words.triumph.stageFeedDetail(entry.rule),
      });
      if (entry.aspectId === state.ownAspect) {
        setBanner({ phase: "scheduled", entry });
      }
    }

    for (const entry of state.activeOwn) {
      const key = entryKey(gameId, "active", entry);
      if (seenActiveRef.current.has(key)) continue;
      seenActiveRef.current.add(key);
      toast.success(words.triumph.activeFeedTitle(entry.name), {
        id: `triumph-active-${key}`,
        description: words.triumph.activeFeedDetail(entry.rule, entry.timeLeft),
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
  return (
    <div className="triumph-banner">
      <TriumphBanner phase={banner.phase} entry={banner.entry} layout={layout} onClose={() => setBanner(null)} />
    </div>
  );
};

export const TriumphBanner = ({
  phase,
  entry,
  layout,
  onClose,
}: TriumphBannerState & { layout: "desktop" | "phone"; onClose: () => void }) => {
  const emissary = resolveAspectEmissary(entry.aspectId);
  const kicker = phase === "active" ? words.triumph.activeBannerKicker : words.triumph.stageReachedKicker(entry.stage);
  const timing =
    phase === "active"
      ? entry.timeLeft
        ? words.triumph.activeLeft(entry.timeLeft)
        : words.triumph.activeToday
      : words.triumph.startsTomorrow;
  return (
    <HudQuestPanel
      layout={layout}
      tone="aspect"
      aspect={entry.aspectId}
      picture={{ icon: emissary.portrait, alt: emissary.name }}
      badge={{ icon: TRIUMPH_ICONS[entry.stage] }}
      kicker={kicker}
      title={entry.name}
      label={entry.name}
      controls={<HudQuestClose onClose={onClose} />}
      attributes={{ role: "status", "data-triumph-banner": phase }}
    >
      <HudQuestLine>{`${entry.rule} · ${timing}`}</HudQuestLine>
    </HudQuestPanel>
  );
};
