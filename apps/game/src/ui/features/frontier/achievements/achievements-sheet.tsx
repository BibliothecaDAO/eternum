import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { words } from "@/ui/design-system/kit/words";
import type { GloryStanding, NativeRows } from "@bibliothecadao/eternum/game-client";

import { useFrameSheet } from "../use-frame-sheet";
import { achievementsPage } from "./achievements-screen";
import { useGloryStanding } from "./use-glory-standing";

export const AchievementsSheet = ({ realm, onClose }: { realm: NativeRows["Structure"]; onClose: () => void }) => {
  const standing = useGloryStanding(realm);
  return standing && <StandingAchievements standing={standing} onClose={onClose} />;
};

const StandingAchievements = ({ standing, onClose }: { standing: GloryStanding; onClose: () => void }) => {
  const size = useHudLayout() === "desktop" ? "wide" : "tall";
  useFrameSheet({
    label: words.achievements.title,
    close: onClose,
    build: (space) => achievementsPage(standing, onClose, space),
    place: "page",
    size,
  });
  return null;
};
