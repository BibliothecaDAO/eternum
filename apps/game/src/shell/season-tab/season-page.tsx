import { useNavigate } from "react-router-dom";

import type { TowerFoot } from "@/three/season/season-stage";
import { words } from "@/ui/design-system/kit/words";
import { useWhatsNewDialog } from "@/ui/features/frontier/whats-new-popup";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { REFERRALS_PATH } from "../referrals/referrals-route";
import { InterfaceStage } from "../three-page/interface-stage";
import { seasonScreen } from "./season-screen";
import { useSeasonScene } from "./use-season-scene";
import { useSeasonView } from "./use-season-view";

export const SeasonPage = () => {
  const layout = useLayout();
  const navigate = useNavigate();
  const news = useWhatsNewDialog();
  const { view, chooseBoard, towers, finishHeight } = useSeasonView(news.unread);
  const build = (feet: readonly TowerFoot[], width: number, height: number) =>
    seasonScreen(
      view,
      feet,
      {
        play: () => navigate("/"),
        invite: () => navigate(REFERRALS_PATH),
        open: (path) => navigate(path),
        readNews: news.show,
        chooseBoard,
      },
      { width, height, phone: layout === "phone" },
    );
  const scene = useSeasonScene({ build, layout, towers, finishHeight });
  return (
    <PageFrame title={words.app.season} scene>
      <InterfaceStage {...scene} />
      {news.dialog}
    </PageFrame>
  );
};
