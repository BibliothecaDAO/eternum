import type { ReactNode } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useCardOverPlace } from "@/launcher/windows/open-windows";
import { SeasonEndCard } from "@/launcher/windows/season-end-card";

import { type SeasonEnd, useSeasonEnd, useSeasonEndPopup } from "./season-reward";
import { SeasonRewardContext, SeasonRewardReadContext } from "./season-reward-context";

export const SeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const signedIn = useIdentitySession().status === "signed-in";
  const { end, isRead } = useSeasonEnd();
  return (
    <SeasonRewardContext.Provider value={end?.reward ?? null}>
      <SeasonRewardReadContext.Provider value={!signedIn || isRead}>
        {end && <SeasonEndPrompt end={end} />}
        {children}
      </SeasonRewardReadContext.Provider>
    </SeasonRewardContext.Provider>
  );
};

const SeasonEndPrompt = ({ end }: { end: SeasonEnd }) => {
  const { open, dismiss } = useSeasonEndPopup(end);
  return useCardOverPlace("season-end", open) ? <SeasonEndCard end={end} dismiss={dismiss} /> : null;
};
