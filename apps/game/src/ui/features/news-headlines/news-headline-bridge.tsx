import {
  safeInteger,
  getScopedGameId,
  viewerAspects,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { useFactView } from "@/hooks/use-fact-view";
import { seasonClockView } from "@/sync/fact-views";
import { createBuildingMilestones } from "./building-milestones";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useCurrentBlockTimestamp } from "@/hooks/helpers/use-block-timestamp";
import { useHeadlineFeedStore } from "./headline-feed-store";
import { type ReactNode, useCallback, useEffect, useMemo, useRef } from "react";

import { structureMapPosition } from "@bibliothecadao/eternum";
import { getActiveGameSyncRuntime } from "@bibliothecadao/eternum/game-sync";
import { DEEP_BEASTS, deepSites, StructureType } from "@bibliothecadao/types";
import { useGame } from "@/hooks/context/game-context";

import { type Headline, HEADLINE_DISPLAY_MS, type ThemedHeadline } from "./headline-types";
import { NewsHeadlineBanner } from "./news-headline-banner";
import { buildCaptureHeadline, buildDeepCaptureHeadline, NEWSWORTHY_CAPTURES } from "./capture-headline";
import { announceHeadline, clearHeadlines, finishHeadline, useHeadlineQueue } from "./headline-queue";
import { useAnnouncedBanner } from "@/shell/standing-prompts";
import { DEEP_SITE_FACES } from "@/ui/features/frontier/deep/deep-site-faces";
import { createWorldEventEntityReader } from "../story-events/world-event-entity-reader";
import { usePlayerNames } from "@/hooks/use-player-profile";
import { words } from "@/ui/design-system/kit/words";

export function NewsHeadlineBridge({ children }: { children?: ReactNode }) {
  const { setup } = useGame();
  const names = usePlayerNames();
  const entityReader = useMemo(() => {
    const projection = getActiveGameSyncRuntime()?.getWorldSpatialProjection();
    return projection ? createWorldEventEntityReader(setup.store, projection, names.text) : null;
  }, [setup.store, names]);

  const address = useAccountStore((state) => state.account?.address);
  const startAt = useFactView(seasonClockView).gameStartMainAt;
  const nowSeconds = useCurrentBlockTimestamp();
  const wasBeforeStart = useRef(false);

  const currentHeadline = useHeadlineQueue((state) => state.queue[0] ?? null);
  const enqueue = useCallback((headline: ThemedHeadline) => {
    announceHeadline(headline);
    useHeadlineFeedStore.getState().publish(headline);
  }, []);

  useEffect(() => {
    return () => {
      useHeadlineFeedStore.setState({ headlines: [] });
      clearHeadlines();
    };
  }, []);

  const shown = useAnnouncedBanner(currentHeadline && `news:${currentHeadline.id}`);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(finishHeadline, HEADLINE_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [shown, currentHeadline]);

  // Ownership headlines follow the native row transition for realms and hyperstructures. A capture's row in the feed is
  // its story, which history keeps for a player who was away; the headline is only the banner.
  useEffect(() => {
    return setup.store.subscribe((changes) => {
      for (const change of changes) {
        if (change.model === "DeepSite") {
          const deep = deepCapture(setup.store, change.current, change.previous, address);
          if (deep) announceHeadline(deep);
          continue;
        }
        if (change.model !== "Structure") continue;
        const { current, previous } = change;
        if (!current || !previous || current.game_id !== getScopedGameId() || current.owner === previous.owner)
          continue;
        if (!NEWSWORTHY_CAPTURES.has(current.base.category as StructureType)) continue;
        const structureId = safeInteger(current.entity_id);
        const site = structureMapPosition(setup.store, current);
        if (!entityReader) continue;
        announceHeadline(
          buildCaptureHeadline({
            structureId,
            isHyperstructure: current.base.category === StructureType.Hyperstructure,
            structureName: entityReader.getStructure(structureId)?.structureName ?? null,
            previousOwner: BigInt(previous.owner),
            newOwner: BigInt(current.owner),
            site,
            viewer: address ? BigInt(address) : null,
            at: Date.now(),
          }),
        );
      }
    });
  }, [setup.store, entityReader, address]);

  useEffect(() => {
    if (!startAt) return;
    if (nowSeconds < startAt) {
      wasBeforeStart.current = true;
      return;
    }
    if (!wasBeforeStart.current) return;
    wasBeforeStart.current = false;
    enqueue(gameStartHeadline(startAt));
  }, [startAt, nowSeconds, enqueue]);

  useEffect(() => {
    const resolveMilestone = createBuildingMilestones([...setup.store.inGame("Building", getScopedGameId())]);
    return setup.store.subscribe((changes) => {
      for (const change of changes) {
        if (change.model !== "Building") continue;
        const { current } = change;
        if (!current || current.game_id !== getScopedGameId()) continue;
        const buildingName = resolveMilestone(current, getActiveGameSyncRuntime()?.getStatus() === "running");
        if (!buildingName) continue;
        const structureId = safeInteger(current.structure_id);
        const structure = entityReader?.getStructure(structureId);
        const realmName = structure?.structureName || words.headline.aRealm;
        enqueue({
          id: `t3-building:${structureId}`,
          type: "t3-building",
          icon: "t3-building",
          title: words.headline.tierThreeTitle,
          description: [words.headline.tierThreeLine(realmName, buildingName)],
          location: structure ? { x: structure.coordX, y: structure.coordY, entityId: structureId } : undefined,
          timestamp: Date.now(),
        });
      }
    });
  }, [setup.store, entityReader, enqueue]);

  return <NewsHeadlineBanner headline={shown ? currentHeadline : null}>{children}</NewsHeadlineBanner>;
}

export const gameStartHeadline = (startAt: number): ThemedHeadline => ({
  id: `game-start:${startAt}`,
  type: "game-start",
  icon: "game-start",
  title: words.headline.gameBegun,
  description: [],
  timestamp: Date.now(),
});

const deepCapture = (
  store: NativeFactStore,
  current: NativeRows["DeepSite"] | undefined,
  previous: NativeRows["DeepSite"] | undefined,
  viewer: string | undefined,
): Headline | null => {
  if (!current || !previous || current.game_id !== getScopedGameId()) return null;
  if (current.aspect === 0 || current.aspect === previous.aspect) return null;
  const kind = deepSites.find(({ id }) => id === current.kind);
  const structure = store.get("Structure", { game_id: current.game_id, entity_id: current.entity_id });
  if (!kind || !structure || structure.owner === 0n) return null;
  return buildDeepCaptureHeadline({
    structureId: safeInteger(current.entity_id),
    site: {
      name: kind.name,
      icon: DEEP_SITE_FACES[kind.key].icon,
      beast: DEEP_BEASTS[kind.key].name,
      at: structureMapPosition(store, structure),
    },
    newOwner: BigInt(structure.owner),
    takerAspect: current.aspect,
    holderAspect: previous.aspect === 0 ? undefined : previous.aspect,
    viewerAspects: viewerAspects(store, current.game_id, viewer ? BigInt(viewer) : null),
    at: Date.now(),
  });
};
