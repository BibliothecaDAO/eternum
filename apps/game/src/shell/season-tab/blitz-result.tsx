import { readGameRows } from "@bibliothecadao/eternum/game-sync";
import type { GameRef } from "@bibliothecadao/eternum/shard";
import { blitzPlaces, type BlitzPlace, readSettledBlitzRace, SETTLED_BLITZ_RACE_MODELS } from "@bibliothecadao/eternum";
import { formatExact } from "@bibliothecadao/types";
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
      entries={places.map(({ player, points, place }) => {
        const own = viewer !== null && BigInt(viewer) === player;
        return {
          key: String(player),
          own,
          onClick: playerLink(`0x${player.toString(16)}`),
          lead: <AppRank rank={place} medal={points > 0} />,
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
    queryFn: ref ? () => readFinishedPlaces(ref) : skipToken,
    staleTime: Infinity,
  });

const readFinishedPlaces = async (ref: GameRef): Promise<BlitzPlace[]> => {
  const shard = await requireOpenShard(ref.chainId);
  const rows = await readGameRows(shard.url, { id: ref.gameId, models: SETTLED_BLITZ_RACE_MODELS });
  return blitzPlaces(readSettledBlitzRace(rows), 0n);
};
