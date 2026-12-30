import { useEffect } from "react";
import { create } from "zustand";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { loadOpening, seeLine, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import { STANDING_PROMPTS } from "@realms-world/identity";

export type StandingPrompt = (typeof STANDING_PROMPTS)[number];

type PromptPlace = "match" | "home" | "asked";
type ClearPlace = Exclude<PromptPlace, "asked">;

const PROMPT_PLACES = {
  "gift-reveal": "match",
  "invite-popup": "home",
  "starknet-bunker-ask": "home",
  "controller-migration": "home",
  "whats-new": "home",
  "partner-check": "home",
  "backup-offer": "asked",
} as const satisfies Record<StandingPrompt, PromptPlace>;

export type HomePrompt = {
  [Prompt in StandingPrompt]: (typeof PROMPT_PLACES)[Prompt] extends "home" ? Prompt : never;
}[StandingPrompt];

export const HOME_PROMPTS = STANDING_PROMPTS.filter((prompt): prompt is HomePrompt => PROMPT_PLACES[prompt] === "home");

const useClearPlaces = create<Record<ClearPlace, boolean>>(() => ({ match: false, home: false }));

export const useClearPlace = (place: ClearPlace, isClear: boolean): void =>
  useEffect(() => {
    useClearPlaces.setState({ [place]: isClear });
    return () => useClearPlaces.setState({ [place]: false });
  }, [place, isClear]);

const useHasItsPlace = (prompt: StandingPrompt): boolean => {
  const place: PromptPlace = PROMPT_PLACES[prompt];
  return useClearPlaces((clear) => place === "asked" || clear[place]);
};

interface Turn {
  id: string;
  rank: number;
  told: readonly string[];
}

const BANNER_RANK = STANDING_PROMPTS.length;

const useTurns = create<{ holder: Turn | null; waiting: readonly Turn[] }>(() => ({ holder: null, waiting: [] }));

const grant = () => {
  const { holder, waiting } = useTurns.getState();
  if (holder !== null || waiting.length === 0) return;
  const next = waiting.reduce((first, turn) => (turn.rank < first.rank ? turn : first));
  useTurns.setState({ holder: next, waiting: waiting.filter((turn) => turn !== next) });
};

const want = (turn: Turn) => {
  useTurns.setState(({ waiting }) => ({ waiting: [...waiting.filter((other) => other.id !== turn.id), turn] }));
  grant();
};

const release = (id: string) => {
  useTurns.setState(({ holder, waiting }) => ({
    holder: holder?.id === id ? null : holder,
    waiting: waiting.filter((turn) => turn.id !== id),
  }));
  grant();
};

const stopWaiting = (id: string) =>
  useTurns.setState(({ waiting }) => ({ waiting: waiting.filter((turn) => turn.id !== id) }));

export const useOpeningOwner = (): string | null => {
  const identity = useIdentitySession();
  const owner = identity.status === "signed-in" ? notificationOwnerOf(identity.session) || null : null;
  useEffect(() => {
    if (identity.status === "loading") return;
    void loadOpening(owner);
  }, [identity.status, owner]);
  return owner;
};

export const useAccountOpening = () => {
  const owner = useOpeningOwner();
  return useOpeningStore((opening) =>
    owner !== null && opening.owner === owner && opening.status === "ready" ? opening : null,
  );
};

export const useIsStandingPromptOpen = (): boolean =>
  useTurns(({ holder }) => holder !== null && holder.rank < BANNER_RANK);

export const isTurnFree = (): boolean => useTurns.getState().holder === null;

export const useStandingPrompt = (
  prompt: StandingPrompt,
  isWanted: boolean,
  lines: readonly string[] = [prompt],
): { open: boolean; waits: boolean; told: readonly string[]; close: () => void } => {
  const hasItsPlace = useHasItsPlace(prompt);
  const due = isWanted && hasItsPlace;
  const opening = useAccountOpening();
  const unseen = opening === null ? "" : lines.filter((line) => !opening.seen.has(line)).join(" ");
  const holder = useTurns((turns) => turns.holder);
  useEffect(() => {
    if (!due) return release(prompt);
    if (unseen === "") return stopWaiting(prompt);
    if (useTurns.getState().holder?.id !== prompt)
      want({ id: prompt, rank: STANDING_PROMPTS.indexOf(prompt), told: unseen.split(" ") });
  }, [due, prompt, unseen]);
  useEffect(() => {
    if (holder?.id === prompt) for (const line of holder.told) void seeLine(line);
  }, [holder, prompt]);
  useEffect(() => {
    return () => release(prompt);
  }, [prompt]);
  const open = holder?.id === prompt && due;
  const waits = isWanted && !hasItsPlace && unseen !== "";
  return { open, waits, told: open ? holder.told : [], close: () => release(prompt) };
};

export const useAnnouncedBanner = (banner: string | null): boolean => {
  const holder = useTurns((turns) => turns.holder);
  useEffect(() => {
    if (banner === null) return;
    want({ id: banner, rank: BANNER_RANK, told: [] });
    return () => release(banner);
  }, [banner]);
  return banner !== null && holder?.id === banner;
};
