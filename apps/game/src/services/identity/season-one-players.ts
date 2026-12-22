import { fetchSeasonOnePlayers, type IdentityProfile } from "@realms-world/identity";

import { appQueryClient } from "@/runtime/query-client";
import { seasonOneRealmName, seasonOneRowOf } from "@/shell/season-tab/archive/season-one";

export const seasonOnePlayersQuery = (realmsId: string | null) => ({
  queryKey: ["season-one-players", realmsId],
  queryFn: () => fetchSeasonOnePlayers(window.location.origin),
  staleTime: Infinity,
});

export const fetchSeasonOneProfiles = async (
  players: readonly string[],
  realmsId: string | null,
): Promise<Record<string, IdentityProfile>> => {
  if (players.length === 0) return {};
  const { profiles } = await appQueryClient.fetchQuery(seasonOnePlayersQuery(realmsId));
  return Object.fromEntries(
    players.map((player) => {
      const row = seasonOneRowOf(player)!;
      const profile = profiles[row];
      return [player, { name: profile?.name ?? seasonOneRealmName(row), portrait: profile?.portrait ?? null }];
    }),
  );
};
