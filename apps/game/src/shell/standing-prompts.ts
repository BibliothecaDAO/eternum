import { useEffect } from "react";
import { create } from "zustand";

import { seeLine, useOpeningOwner, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import type { STANDING_PROMPTS } from "@realms-world/identity";

export type StandingPrompt = (typeof STANDING_PROMPTS)[number];

const useStanding = create<{ prompt: StandingPrompt | null }>(() => ({ prompt: null }));

const release = (prompt: StandingPrompt) => {
  if (useStanding.getState().prompt === prompt) useStanding.setState({ prompt: null });
};

export const useAccountOpening = () => {
  const owner = useOpeningOwner();
  return useOpeningStore((opening) =>
    owner !== null && opening.owner === owner && opening.status === "ready" ? opening : null,
  );
};

export const useStandingPrompt = (prompt: StandingPrompt, due: boolean): { open: boolean; close: () => void } => {
  const unanswered = useAccountOpening()?.seen.has(prompt) === false;
  const standing = useStanding((state) => state.prompt);
  useEffect(() => {
    if (!due) return release(prompt);
    if (!unanswered || useStanding.getState().prompt !== null) return;
    useStanding.setState({ prompt });
    void seeLine(prompt);
  }, [due, prompt, unanswered, standing]);
  useEffect(() => {
    return () => release(prompt);
  }, [prompt]);
  return { open: standing === prompt && due, close: () => release(prompt) };
};
