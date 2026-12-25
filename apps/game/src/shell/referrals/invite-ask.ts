import { useEffect, useRef, useState } from "react";

import { reachMoments } from "@/ui/features/frontier/opening/opening-store";
import { GAME_OPENS } from "@realms-world/identity";

import { useAccountOpening, useStandingPrompt } from "../standing-prompts";

const OPENED_AT_KEY = "realms:game-opened-at:";
const OPEN_GAP_MS = 10 * 60_000;

const countsAsNewOpen = (owner: string): boolean => {
  const now = Date.now();
  try {
    const last = Number(window.localStorage.getItem(OPENED_AT_KEY + owner) ?? 0);
    if (now - last < OPEN_GAP_MS) return false;
    window.localStorage.setItem(OPENED_AT_KEY + owner, String(now));
  } catch {
    return false;
  }
  return true;
};

const isInView = () => document.visibilityState === "visible";

const useArrivals = () => {
  const [arrivals, setArrivals] = useState(0);
  useEffect(() => {
    const arrive = () => {
      if (isInView()) setArrivals((count) => count + 1);
    };
    document.addEventListener("visibilitychange", arrive);
    return () => document.removeEventListener("visibilitychange", arrive);
  }, []);
  return arrivals;
};

export const useCountGameOpen = (clear: boolean): void => {
  const opening = useAccountOpening();
  const arrival = useArrivals();
  const countedArrival = useRef<number | null>(null);
  useEffect(() => {
    if (!clear || !isInView() || !opening?.owner || countedArrival.current === arrival) return;
    countedArrival.current = arrival;
    if (!countsAsNewOpen(opening.owner)) return;
    const next = GAME_OPENS.find((open) => !opening.reached.has(open));
    if (next) void reachMoments([next]);
  }, [clear, arrival, opening]);
};

export type InvitePopupAsk = { close: () => void };

export const useInvitePopup = (): InvitePopupAsk | null => {
  const isOpenedEnough = useAccountOpening()?.reached.has(GAME_OPENS[GAME_OPENS.length - 1]) === true;
  const prompt = useStandingPrompt("invite-popup", isOpenedEnough);
  return prompt.open ? { close: prompt.close } : null;
};
