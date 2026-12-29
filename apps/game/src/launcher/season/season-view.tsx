import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";

import { useOrderIntent } from "@/shell/play/order-intent";
import { usePlayFacts } from "@/shell/play/play-facts";
import { useSeasonPrizes } from "@/shell/value/season-prizes";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH, GAMES_PATH, NEXT_SEASON_PATH } from "../places-route";
import { useBuiltPlace, useHasLanded } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePressedThings } from "../use-pressed-things";
import { usePurse } from "../use-purse";
import { useIsChatOpenBeside } from "../windows/launcher-chat";
import { closeChat } from "../windows/place-dock";
import { useReportedFailure } from "../windows/service-failure";
import { arePastSeasonsLeftOpen, boardLeftOpen, leavePastSeasonsOpen } from "./board-left-open";
import { seasonScreen } from "./season-screen";
import { type SeasonFold } from "./season-race-screen";
import { useSeasonView } from "./use-season-view";

interface OpenedAt {
  season: string | null;
  window: SeasonFold | null;
}

export const SeasonView = () => {
  const { id = null } = useParams();
  const purse = usePurse();
  const ways = usePlaceDoors();
  const { opening, now } = usePlayFacts();
  const order = useOrderIntent().intent.data?.order ?? null;
  const place = useBuiltPlace("season");
  const hasLanded = useHasLanded();
  const [openedAt, setOpenedAt] = useState<OpenedAt>(() => ({
    season: id,
    window: boardLeftOpen() !== null ? "board" : arePastSeasonsLeftOpen() ? "past" : null,
  }));
  const isChatOpen = useIsChatOpenBeside();
  const opened = openedAt.season === id && !isChatOpen ? openedAt.window : null;
  const setOpened = (window: SeasonFold | null) => {
    if (window !== null) closeChat();
    setOpenedAt({ season: id, window });
  };
  const { season, view, chooseBoard, towers, finishHeight, ownAspect, currentTitle } = useSeasonView(id);
  const { data: prizes, error: prizesUnread } = useSeasonPrizes(season?.status === "Live" ? season : null);
  useReportedFailure("season", prizesUnread);
  const standings =
    view.state === "race" && !view.race.end?.stood.length ? JSON.stringify([towers, finishHeight]) : null;
  useEffect(() => {
    if (standings === null) return;
    const [entries, goal] = JSON.parse(standings) as [typeof towers, number];
    place?.standTowers(entries, goal);
  }, [place, standings]);
  const stood =
    view.state === "race" && view.race.end?.stood.length
      ? JSON.stringify(view.race.end.stood.map(({ share }) => share))
      : null;
  useEffect(() => {
    if (stood !== null) place?.standPlayers(JSON.parse(stood) as number[]);
  }, [place, stood]);
  const openBoard = (board: Parameters<typeof chooseBoard>[0]) => {
    chooseBoard(board);
    setOpened("board");
  };
  const backToPastSeasons = () => {
    ways.follow(ways.doors.season.href);
    leavePastSeasonsOpen();
  };
  const toggle = (fold: SeasonFold) => {
    if (opened === fold) return setOpened(null);
    if (fold === "board" && view.state === "race") return openBoard(view.race.board);
    setOpened(fold);
  };
  usePressedThings(
    place,
    {
      "tower-1": () => openBoard(1),
      "tower-2": () => openBoard(2),
      "tower-3": () => openBoard(3),
      "tower-4": () => openBoard(4),
    },
    undefined,
    () => ways.follow(HOME_PATH),
  );
  usePlaceView((screen) =>
    seasonScreen(
      {
        view,
        feetIn: (room) => place?.feet(screen, room) ?? [],
        pools: prizes?.pools ?? null,
        opened,
        isChatOpen,
        next:
          opening && season?.status !== "Live"
            ? {
                title: words.seasonNamed(opening.season),
                line: words.preseason.opensIn(opening.startsAt - now),
                isRegistered: order !== null,
              }
            : null,
        purse,
        ways,
        hasLanded,
      },
      {
        chooseBoard,
        openBoard,
        toggle,
        joinFaction: season?.status === "Live" && ownAspect === null ? () => ways.follow(GAMES_PATH) : null,
        openNext: () => ways.follow(NEXT_SEASON_PATH),
        backToCurrent: currentTitle === null ? null : { season: currentTitle, open: backToPastSeasons },
      },
      screen,
    ),
  );
  return null;
};
