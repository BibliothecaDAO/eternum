import { useGame } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useStoryEvents, type ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { useAttackSeen } from "@/shell/profile/alerts-ask";
import { DEEP_SITE_FACES } from "@/ui/features/frontier/deep/deep-site-faces";
import { storyActionIdentity } from "@/ui/features/event-feed/event-stories";
import { structureMapPosition } from "@bibliothecadao/eternum";
import { getScopedGameId, safeInteger, viewerAspects, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { mergeWindowOf } from "@bibliothecadao/notifications";
import { deepSites } from "@bibliothecadao/types";
import { useEffect, useRef } from "react";

import { buildDeepAttackHeadline, type DeepAttack } from "./capture-headline";
import { announceHeadline } from "./headline-queue";

const FRESH_MS = 20_000;

export const DeepAttackHeadlines = () => {
  const { setup } = useGame();
  const store = setup.store;
  const viewer = useAccountStore((state) => state.account?.address);
  const { data: battles = [] } = useStoryEvents(350, "BattleEvent");
  const seen = useRef<Set<string> | null>(null);
  const lastCard = useRef(new Map<string, number>());
  useEffect(() => {
    const previous = seen.current;
    seen.current = new Set(battles.map(storyActionIdentity));
    if (!previous || !viewer) return;
    for (const battle of battles) {
      if (previous.has(storyActionIdentity(battle)) || Date.now() - battle.timestampMs > FRESH_MS) continue;
      const attack = deepAttackOf(store, battle, BigInt(viewer));
      if (!attack) continue;
      useAttackSeen.getState().see();
      if (tellsDeepAttack(lastCard.current, attack)) announceHeadline(buildDeepAttackHeadline(attack));
    }
  }, [battles, store, viewer]);
  return null;
};

export const tellsDeepAttack = (lastCard: Map<string, number>, attack: DeepAttack): boolean => {
  const key = `${attack.structureId}:${attack.target}`;
  if (attack.at - (lastCard.get(key) ?? -Infinity) < (mergeWindowOf(attack.target) ?? 0)) return false;
  lastCard.set(key, attack.at);
  return true;
};

export const deepAttackOf = (
  store: NativeFactStore,
  battle: ProcessedStoryEvent,
  viewer: bigint,
): DeepAttack | null => {
  const gameId = getScopedGameId();
  const payload = battle.storyPayload;
  const defender = payload.defender as { player?: unknown; after?: unknown } | undefined;
  const siteId = safeInteger(BigInt(String(payload.defender_id ?? 0)));
  const site = store.get("DeepSite", { game_id: gameId, entity_id: siteId });
  const kind = site && deepSites.find(({ id }) => id === site.kind);
  const structure = site && store.get("Structure", { game_id: gameId, entity_id: siteId });
  if (!site || !kind || !structure || site.aspect === 0) return null;
  const ownGuard = defender?.player !== undefined && BigInt(String(defender.player)) === viewer;
  if (!ownGuard && !viewerAspects(store, gameId, viewer).has(site.aspect)) return null;
  const fell = ownGuard && BigInt(String(defender?.after ?? 1)) === 0n;
  return {
    structureId: siteId,
    site: { name: kind.name, icon: DEEP_SITE_FACES[kind.key].icon, at: structureMapPosition(store, structure) },
    target: fell ? "guard-fell" : ownGuard ? "guard-attacked" : "aspect-site-attacked",
    aspect: site.aspect,
    at: battle.timestampMs,
  };
};
