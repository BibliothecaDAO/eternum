import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import { wholePrizeOf } from "@/ui/features/frontier/achievements/prizes-screen";

import { useBuiltPlace } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { boardLeftOpen } from "./board-left-open";
import { seasonScreen } from "./season-screen";
import { BoardWindow, PastSeasonsWindow, PrizesWindow, ResultWindow } from "./season-windows";
import { useSeasonPrizes } from "./use-season-prizes";
import { useSeasonView } from "./use-season-view";

type Opened = "board" | "past" | "prizes" | "result";

interface OpenedAt {
  season: string | null;
  window: Opened | null;
}

export const SeasonView = () => {
  const { id = null } = useParams();
  const purse = usePurse();
  const ways = usePlaceDoors();
  const place = useBuiltPlace("season");
  const [openedAt, setOpenedAt] = useState<OpenedAt>(() => ({
    season: id,
    window: boardLeftOpen() === null ? null : "board",
  }));
  const opened = openedAt.season === id ? openedAt.window : null;
  const setOpened = (window: Opened | null) => setOpenedAt({ season: id, window });
  const { season, view, chooseBoard, towers, finishHeight } = useSeasonView(id);
  const pools = useSeasonPrizes(season?.status === "Live" ? season : null);
  const standings = JSON.stringify([towers, finishHeight]);
  useEffect(() => {
    const [entries, goal] = JSON.parse(standings) as [typeof towers, number];
    place?.standTowers(entries, goal);
  }, [place, standings]);
  const past = view.state === "race" ? view.past : [];
  usePlaceView((screen) =>
    seasonScreen(
      { view, feetIn: (room) => place?.feet(screen, room) ?? [], prize: pools && wholePrizeOf(pools), purse, ways },
      {
        openBoard: (board) => {
          chooseBoard(board);
          setOpened("board");
        },
        openPast: past.length > 0 ? () => setOpened("past") : null,
        openPrizes: () => setOpened("prizes"),
        openResult: () => setOpened("result"),
      },
      screen,
    ),
  );
  const close = () => setOpened(null);
  if (view.state !== "race") return null;
  if (opened === "board" && view.race.cards.length > 0)
    return <BoardWindow race={view.race} chooseBoard={chooseBoard} close={close} />;
  if (opened === "past") return <PastSeasonsWindow past={past} close={close} />;
  if (opened === "prizes" && pools) return <PrizesWindow pools={pools} close={close} />;
  if (opened === "result" && view.race.result) return <ResultWindow result={view.race.result} close={close} />;
  return null;
};
