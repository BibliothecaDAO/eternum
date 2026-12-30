import { useState } from "react";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import type { AspectId } from "@bibliothecadao/types";
import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { kitOf } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { useFrameSheet } from "../use-frame-sheet";
import { achievementsPage } from "../achievements/achievements-screen";
import { achievementBadge, lastStepLine, useSeenOnceLeft } from "../achievements/new-steps";
import { prizesPage } from "../achievements/prizes-screen";
import type { useSeasonProgress } from "../achievements/use-season-progress";
import { usePrizePools, useSharesPrizePools } from "../achievements/use-prize-pools";
import { seasonPage, type SeasonPageView } from "./season-page-screen";

type SeasonTab = "standings" | "achievements";
export interface SeasonProps {
  progress?: ReturnType<typeof useSeasonProgress>;
  onClose: () => void;
}

interface FrameProps extends SeasonProps {
  view: SeasonPageView;
  chooseBoard?: (aspect: AspectId | 0) => void;
}

const usePageSize = () => (useHudLayout() === "desktop" ? "wide" : "tall");

export const SeasonFrame = (props: FrameProps) => {
  const [page, choose] = useState<SeasonTab | "prizes">("standings");
  if (page === "prizes" && props.progress)
    return <Prizes realm={props.progress.realm} onClose={() => choose("achievements")} />;
  return <SeasonTabs {...props} page={props.progress && page !== "prizes" ? page : "standings"} choose={choose} />;
};

const SeasonTabs = ({
  view,
  onClose,
  chooseBoard = () => undefined,
  progress,
  page,
  choose,
}: FrameProps & {
  page: SeasonTab;
  choose: (tab: SeasonTab | "prizes") => void;
}) => {
  const paysPrizes = useSharesPrizePools();
  const reading = page === "achievements" ? progress : null;
  useSeenOnceLeft(reading ? page : null, reading ? reading.fresh.map(lastStepLine) : []);
  useFrameSheet({
    label: words.seasonBoard.title,
    place: "page",
    close: onClose,
    size: usePageSize(),
    build(space) {
      const badge = achievementBadge(progress?.fresh.length ?? 0);
      const tabs = progress
        ? kitOf(space.look).tabs({
            phone: space.look.phone,
            label: words.seasonWord,
            choices: [
              { key: "standings", label: words.standings },
              {
                key: "achievements",
                label: words.achievements.title,
                badge: badge && { word: badge.count, label: badge.label },
              },
            ],
            chosen: page,
            choose,
          })
        : undefined;
      if (!reading) return seasonPage(view, { close: onClose, chooseBoard, tabs }, space);
      return achievementsPage(
        reading.standing,
        { close: onClose, openPrizes: paysPrizes ? () => choose("prizes") : undefined, tabs },
        space,
        reading.seen,
      );
    },
  });
  return null;
};

const Prizes = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const size = usePageSize();
  const pools = usePrizePools(realm.entity_id);
  useFrameSheet({
    label: words.prizes.title,
    close: onClose,
    build: (space) => prizesPage(pools, onClose, space),
    place: "page",
    size,
  });
  return null;
};
