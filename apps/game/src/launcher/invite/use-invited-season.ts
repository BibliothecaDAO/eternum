import { type AspectSeasonGame, isAspectSeason } from "@/shell/herald";
import { usePlayFacts } from "@/shell/play/play-facts";
import { chooseSeason, hasSeasonRealm } from "@/shell/season-pick";

import { useOpenedLink } from "./use-opened-link";

const isWaitingForHome = (season: AspectSeasonGame): boolean => season.status === "Live" && !hasSeasonRealm(season);

export const useInvitedSeason = () => {
  const { games, directory, signedIn, sessionStatus, identityFailure, opening } = usePlayFacts();
  const link = useOpenedLink();
  const isPending =
    link.status === "loading" || directory.isPending || (sessionStatus === "loading" && identityFailure === null);
  const shared = link.status === "open" && link.shared.kind === "aspect" ? link.shared : null;
  const season = chooseSeason(games, signedIn);
  const isInvited = opening === null && shared !== null && isAspectSeason(season) && isWaitingForHome(season);
  return { isPending, invited: isInvited ? { shared, season } : null };
};
