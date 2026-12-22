import { useEffect } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { openedFrom } from "@/shell/frame/opened-from";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { useNewsWindow } from "../windows/news-card";
import { useBuiltPlace } from "../standing";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { seasonScreen } from "./season-screen";
import { useSeasonView } from "./use-season-view";

export const SeasonView = () => {
  const navigate = useNavigate();
  const here = useLocation();
  const { id = null } = useParams();
  const news = useNewsWindow();
  const purse = usePurse();
  const place = useBuiltPlace("season");
  const { view, chooseBoard, towers, finishHeight } = useSeasonView(news.unread, id);
  const standings = JSON.stringify([towers, finishHeight]);
  useEffect(() => {
    const [entries, goal] = JSON.parse(standings) as [typeof towers, number];
    place?.standTowers(entries, goal);
  }, [place, standings]);
  usePlaceView((screen) =>
    seasonScreen(
      view,
      place?.feet(screen) ?? [],
      {
        play: () => navigate("/"),
        invite: () => navigate(REFERRALS_PATH),
        open: (path) => navigate(path, { state: openedFrom(here) }),
        readNews: news.show,
        chooseBoard,
      },
      purse,
      screen,
    ),
  );
  return news.window;
};
