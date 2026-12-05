import { useEffect } from "react";

import { reachMoments } from "@/ui/features/frontier/opening/opening-store";
import { GAME_OPENS } from "@realms-world/identity";

import { useAccountOpening, useStandingPrompt } from "../standing-prompts";

const COUNTED_KEY = "realms:game-open-counted";

const countsAsNewOpen = (owner: string): boolean => {
  try {
    if (window.sessionStorage.getItem(COUNTED_KEY) === owner) return false;
    window.sessionStorage.setItem(COUNTED_KEY, owner);
  } catch {
    return false;
  }
  return true;
};

const useCountGameOpen = (clear: boolean) => {
  const opening = useAccountOpening();
  useEffect(() => {
    if (!clear || !opening?.owner || !countsAsNewOpen(opening.owner)) return;
    const next = GAME_OPENS.find((open) => !opening.reached.has(open));
    if (next) void reachMoments([next]);
  }, [clear, opening]);
  return opening?.reached.has(GAME_OPENS[GAME_OPENS.length - 1]) === true;
};

export type InvitePopupAsk = { close: () => void };

export const useInvitePopup = (clear: boolean): InvitePopupAsk | null => {
  const opened = useCountGameOpen(clear);
  const prompt = useStandingPrompt("invite-popup", clear && opened);
  return prompt.open ? { close: prompt.close } : null;
};
