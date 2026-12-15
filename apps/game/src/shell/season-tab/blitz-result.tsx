import { readGameRows, type HeraldGameSnapshot } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { formatExact, VICTORY_POINTS_MULTIPLIER } from "@bibliothecadao/types";
import { skipToken, useQuery } from "@tanstack/react-query";

import { requireOpenShard } from "@/runtime/world/shards";
import { AppBoard, AppEmpty, AppPanel, AppRank } from "@/ui/design-system/kit/app-elements";
import { PlayerName } from "@/ui/design-system/kit/player-name";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { words } from "@/ui/design-system/kit/words";

import { type DirectoryGame, gameRefOf, useRealmsPlayer } from "../herald";
import { Loading } from "../loading";
import { usePlayerLink } from "../profile/player-route";
import { gameTitle } from "./history-row";

const STANDING_MODELS = ["PlayerEntry", "BlitzPoints"] as const;

type BlitzPlace = { player: string; points: number; rank: number };

export const BlitzResult = ({ game }: { game: DirectoryGame }) => {
  const settled = game.status === "Settled";
  const standings = useBlitzStandings(settled ? gameRefOf(game) : null);
  return (
    <AppPanel title={gameTitle(game)} painting="blitz-spires">
      {!settled && <AppEmpty icon="hourglass" line={words.result.counting} />}
      {settled && standings.isPending && <Loading />}
      {standings.isError && (
        <ServiceFailure service="results" error={standings.error} retry={() => void standings.refetch()} />
      )}
      {standings.data && <BlitzBoard places={standings.data} />}
    </AppPanel>
  );
};

const BlitzBoard = ({ places }: { places: readonly BlitzPlace[] }) => {
  const { data: viewer } = useRealmsPlayer();
  const playerLink = usePlayerLink();
  return (
    <AppBoard
      rows={10}
      entries={places.map(({ player, points, rank }) => {
        const own = viewer !== null && BigInt(viewer) === BigInt(player);
        return {
          key: player,
          own,
          onClick: playerLink(player),
          lead: <AppRank rank={rank} medal={points > 0} />,
          name: <PlayerName account={player} you={own} portrait />,
          figures: [{ icon: "victory", value: formatExact(points), label: words.result.points }],
        };
      })}
    />
  );
};

const useBlitzStandings = (ref: GameRef | null) =>
  useQuery({
    queryKey: ["shell", "blitz-standings", ref?.chainId, ref?.gameId],
    queryFn: ref
      ? async () =>
          blitzStandingsOf(
            await readGameRows((await requireOpenShard(ref.chainId)).url, { id: ref.gameId, models: STANDING_MODELS }),
          )
      : skipToken,
    staleTime: Infinity,
  });

const blitzStandingsOf = (snapshot: HeraldGameSnapshot): BlitzPlace[] => {
  const points = new Map(
    rowsOf(snapshot, "BlitzPoints").map((row) => [BigInt(String(row.player)), BigInt(String(row.points))]),
  );
  const pointsOf = (player: string) => points.get(BigInt(player)) ?? 0n;
  const players = rowsOf(snapshot, "PlayerEntry").map((row) => String(row.player));
  return players
    .map((player) => ({
      player,
      points: Math.floor(Number(pointsOf(player)) / VICTORY_POINTS_MULTIPLIER),
      rank: 1 + players.filter((other) => pointsOf(other) > pointsOf(player)).length,
    }))
    .toSorted((a, b) => a.rank - b.rank || (BigInt(a.player) < BigInt(b.player) ? -1 : 1));
};

const rowsOf = (snapshot: HeraldGameSnapshot, model: (typeof STANDING_MODELS)[number]) =>
  snapshot.models.find((each) => each.model === model)?.rows.map(({ value }) => value) ?? [];
