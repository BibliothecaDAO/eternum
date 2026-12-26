import { fetchSeasonZeroPlayer } from "@realms-world/identity";

export const seasonZeroPlayerQuery = (realmsId: string) => ({
  queryKey: ["season-zero-player", realmsId],
  queryFn: () => fetchSeasonZeroPlayer(window.location.origin),
  staleTime: Infinity,
});
