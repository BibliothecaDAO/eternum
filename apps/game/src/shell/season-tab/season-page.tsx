import "./season-scene.css";

import { useNavigate } from "react-router-dom";

import type { TowerFoot } from "@/three/season/season-stage";
import { AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";
import { useWhatsNewDialog } from "@/ui/features/frontier/whats-new-popup";

import { useLayout } from "../frame/layout";
import { PageFrame } from "../frame/page-frame";
import { REFERRALS_PATH } from "../referrals/referrals-route";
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
        open: (to) => (to.startsWith("/") ? navigate(to) : window.open(to, "_blank", "noopener")),
        readNews: news.show,
        chooseBoard,
      },
      { width, height, phone: layout === "phone" },
    );
  const { canvasHost, surface, ready, blocked } = useSeasonScene({ build, layout, towers, finishHeight });
  return (
    <PageFrame title={words.app.season} scene>
      <div
        className="season-scene"
        data-season-scene
        data-ready={ready || undefined}
        data-blocked={blocked || undefined}
      >
        <div ref={canvasHost} className="season-scene__canvas" aria-hidden />
        <div ref={surface} className="season-scene__surface" />
        {blocked && <AppNotice tone="bad" line={words.doorway.graphicsBlocked} />}
      </div>
      {news.dialog}
    </PageFrame>
  );
};
