import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { configManager, siteFrontierBeast, siteGuardKind } from "@bibliothecadao/eternum";
import {
  fetchHeraldExpeditionSite,
  type NativeFactStore,
  type NativeRows,
  requireShard,
} from "@bibliothecadao/eternum/game-client";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

const SITES = ["ExpeditionSite", "Guard"] as const;

/** What a site always is: its kind, its place and its starting guard. */
interface SiteFacts {
  site: Pick<NativeRows["ExpeditionSite"], "category" | "col" | "row" | "game_id">;
  guard: ReturnType<typeof siteGuardKind>;
}

/**
 * A site's lasting facts: from its row when the player's map holds it, else from Herald's row for that site, for a
 * story far from the player's armies. Undefined while that row is on its way, or where no one holds it.
 */
const useSiteFacts = (siteId: number): SiteFacts | undefined => {
  const gameId = configManager.getActiveGameId();
  const selectHeld = useCallback(
    (store: NativeFactStore): SiteFacts | undefined => {
      const site = store.get("ExpeditionSite", { game_id: gameId, entity_id: siteId });
      return site && { site, guard: siteGuardKind(store, site) };
    },
    [gameId, siteId],
  );
  const held = useNativeSelection(SITES, selectHeld);
  const shard = requireShard();
  // A site's kind, place and starting guard never change, so its row is read once.
  const far = useQuery({
    queryKey: ["herald-site", shard.url, gameId, siteId],
    queryFn: () => fetchHeraldExpeditionSite(shard, gameId, siteId),
    enabled: held === undefined,
    staleTime: Infinity,
  });
  if (held) return held;
  return far.data
    ? {
        site: {
          game_id: gameId,
          category: Number(far.data.category),
          col: Number(far.data.col),
          row: Number(far.data.row),
        },
        guard: (far.data.guard_category ?? undefined) as SiteFacts["guard"],
      }
    : undefined;
};

/** A site's guard painting, as the map and the site's card draw it (siteFrontierBeast → beastMeaning). */
export const useSiteBeastMeaning = (siteId: number): IconMeaning | undefined => {
  const {
    setup: { store },
  } = useGame();
  const facts = useSiteFacts(siteId);
  const beast = facts && siteFrontierBeast(store, facts.site, facts.guard);
  return beast && beastMeaning(beast.beast);
};
