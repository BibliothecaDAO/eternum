import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { words } from "@/ui/design-system/kit/words";
import type { GloryStanding, NativeRows } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { useFrameSheet } from "../use-frame-sheet";
import { achievementsPage } from "./achievements-screen";
import { lastStepLine, newStepsOf, useSeenLines, useSeenOnceLeft } from "./new-steps";
import { prizesPage } from "./prizes-screen";
import { useGloryStanding } from "./use-glory-standing";
import { usePrizePools, useSharesPrizePools } from "./use-prize-pools";

const usePageSize = () => (useHudLayout() === "desktop" ? "wide" : "tall");

export const AchievementsSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const standing = useGloryStanding(realm);
  const [onPrizes, setOnPrizes] = useState(false);
  if (!standing) return null;
  return onPrizes ? (
    <Prizes realm={realm} onClose={() => setOnPrizes(false)} />
  ) : (
    <StandingAchievements standing={standing} onClose={onClose} openPrizes={() => setOnPrizes(true)} />
  );
};

const StandingAchievements = ({
  standing,
  onClose,
  openPrizes,
}: {
  standing: GloryStanding;
  onClose: () => void;
  openPrizes: () => void;
}) => {
  const size = usePageSize();
  const paysPrizes = useSharesPrizePools();
  const seen = useSeenLines();
  useSeenOnceLeft("achievements", newStepsOf(standing, seen).map(lastStepLine));
  useFrameSheet({
    label: words.achievements.title,
    close: onClose,
    build: (space) =>
      achievementsPage(standing, { close: onClose, openPrizes: paysPrizes ? openPrizes : undefined }, space, seen),
    place: "page",
    size,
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
