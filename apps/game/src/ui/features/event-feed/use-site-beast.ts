import { useGame } from "@/hooks/context/game-context";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { configManager, siteFrontierBeast, siteGuardKind } from "@bibliothecadao/eternum";
import { fetchHeraldExpeditionSite, type NativeRows, requireShard } from "@bibliothecadao/eternum/game-client";
import { useQueries } from "@tanstack/react-query";

type HeraldSite = NonNullable<Awaited<ReturnType<typeof fetchHeraldExpeditionSite>>>;

const SITES = ["ExpeditionSite", "Guard"] as const;

/** What a site always is: its kind, its place and its starting guard. */
interface SiteFacts {
  site: Pick<NativeRows["ExpeditionSite"], "category" | "col" | "row" | "game_id">;
  guard: ReturnType<typeof siteGuardKind>;
}

const siteAsHerald = (gameId: number, row: HeraldSite): SiteFacts => ({
  site: { game_id: gameId, category: Number(row.category), col: Number(row.col), row: Number(row.row) },
  guard: (row.guard_category ?? undefined) as SiteFacts["guard"],
});

const useSiteFacts = (siteIds: readonly number[]): ReadonlyMap<number, SiteFacts> => {
  const gameId = configManager.getActiveGameId();
  const held = useNativeSelection(SITES, (store) =>
    siteIds.map((id): SiteFacts | null => {
      const site = store.get("ExpeditionSite", { game_id: gameId, entity_id: id });
      return site ? { site, guard: siteGuardKind(store, site) } : null;
    }),
  );
  const shard = requireShard();
  const far = useQueries({
    queries: siteIds.map((siteId, index) => ({
      queryKey: ["herald-site", shard.url, gameId, siteId],
      queryFn: () => fetchHeraldExpeditionSite(shard, gameId, siteId),
      enabled: !held[index],
      staleTime: Infinity,
    })),
  });
  return new Map(
    siteIds.flatMap((id, index): [number, SiteFacts][] => {
      const row = far[index]?.data;
      const facts = held[index] ?? (row && siteAsHerald(gameId, row));
      return facts ? [[id, facts]] : [];
    }),
  );
};

export const useSiteBeasts = (siteIds: readonly number[]): ReadonlyMap<number, IconMeaning> => {
  const {
    setup: { store },
  } = useGame();
  const facts = useSiteFacts(siteIds);
  return new Map(
    [...facts].flatMap(([id, { site, guard }]): [number, IconMeaning][] => {
      const beast = siteFrontierBeast(store, site, guard);
      return beast ? [[id, beastMeaning(beast.beast)]] : [];
    }),
  );
};
