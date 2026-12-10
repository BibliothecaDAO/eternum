import { useGame } from "@/hooks/context/game-context";
import { useAnnouncedBanner } from "@/shell/standing-prompts";
import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
import { triggerTriumphTroopVfx } from "@/three/effects/triumph-troop-vfx";
import { HudQuestLine, HudQuestClose, HudQuestPanel } from "@/ui/design-system/kit/quest-panel";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import type { ExpeditionRules } from "@bibliothecadao/eternum";
import { TRIUMPH_MODELS, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { aspectName } from "@bibliothecadao/types";
import { useCallback, useEffect, useRef, useState } from "react";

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
  const [banners, setBanners] = useState<readonly (TriumphBannerState & { key: string })[]>([]);
  const announce = (banner: TriumphBannerState & { key: string }) => setBanners((queued) => [...queued, banner]);
  const finish = useCallback(() => setBanners(([, ...rest]) => rest), []);
  const banner = banners[0] ?? null;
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
      if (entry.aspectId === state.ownAspect) announce({ phase: "scheduled", entry, key });
      else
        toast.info(words.triumph.stageFeedTitle(aspectName(entry.aspectId), entry.stage, entry.name), {
          id: `triumph-scheduled-${key}`,
          description: words.triumph.stageFeedDetail(entry.rule),
        });
    }

    for (const entry of state.activeOwn) {
      const key = entryKey(gameId, "active", entry);
      if (seenActiveRef.current.has(key)) continue;
      seenActiveRef.current.add(key);
      announce({ phase: "active", entry, key });
      triggerTriumphTroopVfx(entry.aspectId);
    }
  }, [realm, state]);

  const shown = useAnnouncedBanner(banner && `triumph:${banner.key}`);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(finish, TRIUMPH_BANNER_MS);
    return () => clearTimeout(timer);
  }, [shown, banner?.key, finish]);

  if (!banner || !shown) return null;
  return <TriumphBanner phase={banner.phase} entry={banner.entry} layout={layout} onClose={finish} />;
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
