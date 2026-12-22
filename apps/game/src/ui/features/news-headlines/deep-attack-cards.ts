import type { ProcessedStoryEvent } from "@/hooks/store/use-story-events-store";
import { DEEP_SITE_FACES } from "@/ui/features/frontier/deep/deep-site-faces";
import { structureMapPosition } from "@bibliothecadao/eternum";
import { getScopedGameId, safeInteger, viewerAspects, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { mergeWindowOf } from "@bibliothecadao/notifications";
import { deepSites } from "@bibliothecadao/types";

import { buildDeepAttackHeadline, type DeepAttack } from "./capture-headline";

export const deepAttackCards = (
  store: NativeFactStore,
  battles: readonly ProcessedStoryEvent[],
  viewer: bigint,
  lastCard: Map<string, number>,
) => {
  const attacks = battles.flatMap((battle) => deepAttackOf(store, battle, viewer) ?? []);
  return {
    seen: attacks.length > 0,
    cards: attacks.filter((attack) => tellsDeepAttack(lastCard, attack)).map(buildDeepAttackHeadline),
  };
};

const tellsDeepAttack = (lastCard: Map<string, number>, attack: DeepAttack): boolean => {
  const key = `${attack.structureId}:${attack.target}`;
  if (attack.at - (lastCard.get(key) ?? -Infinity) < (mergeWindowOf(attack.target) ?? 0)) return false;
  lastCard.set(key, attack.at);
  return true;
};

const deepAttackOf = (store: NativeFactStore, battle: ProcessedStoryEvent, viewer: bigint): DeepAttack | null => {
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
    site: { name: kind.name, icon: DEEP_SITE_FACES[kind.family].icon, at: structureMapPosition(store, structure) },
    target: fell ? "guard-fell" : ownGuard ? "guard-attacked" : "aspect-site-attacked",
    aspect: site.aspect,
    at: battle.timestampMs,
  };
};
