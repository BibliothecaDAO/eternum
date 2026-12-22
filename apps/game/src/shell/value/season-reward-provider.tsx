import type { ReactNode } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useCardOverPlace } from "@/launcher/windows/open-windows";
import { SeasonEndCard } from "@/launcher/windows/season-end-card";

import { type SeasonEnd, useSeasonEnd, useSeasonEndPopup } from "./season-reward";
import { SeasonRewardContext } from "./season-reward-context";

export const SeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return <>{children}</>;
  return <SignedInSeasonRewardProvider>{children}</SignedInSeasonRewardProvider>;
};

const SignedInSeasonRewardProvider = ({ children }: { children: ReactNode }) => {
  const end = useSeasonEnd();
  return (
    <SeasonRewardContext.Provider value={end?.reward ?? null}>
      {end && <SeasonEndPrompt end={end} />}
      {children}
    </SeasonRewardContext.Provider>
  );
};

const SeasonEndPrompt = ({ end }: { end: SeasonEnd }) => {
  const { open, dismiss } = useSeasonEndPopup(end);
  return useCardOverPlace("season-end", open) ? <SeasonEndCard end={end} dismiss={dismiss} /> : null;
};
