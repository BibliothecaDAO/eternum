import { useEffect } from "react";
import { create } from "zustand";

import { notificationOwnerOf, useIdentitySession } from "@/hooks/context/identity-session";
import { loadOpening, seeLine, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import type { STANDING_PROMPTS } from "@realms-world/identity";

export type StandingPrompt = (typeof STANDING_PROMPTS)[number];

const useStanding = create<{ prompt: StandingPrompt | null; told: readonly string[] }>(() => ({
  prompt: null,
  told: [],
}));

const release = (prompt: StandingPrompt) => {
  if (useStanding.getState().prompt === prompt) useStanding.setState({ prompt: null, told: [] });
};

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

export const useStandingPrompt = (
  prompt: StandingPrompt,
  due: boolean,
  lines: readonly string[] = [prompt],
): { open: boolean; told: readonly string[]; close: () => void } => {
  const opening = useAccountOpening();
  const unseen = opening === null ? "" : lines.filter((line) => !opening.seen.has(line)).join(" ");
  const standing = useStanding();
  useEffect(() => {
    if (!due) return release(prompt);
    if (unseen === "" || useStanding.getState().prompt !== null) return;
    const told = unseen.split(" ");
    useStanding.setState({ prompt, told });
    for (const line of told) void seeLine(line);
  }, [due, prompt, unseen, standing.prompt]);
  useEffect(() => {
    return () => release(prompt);
  }, [prompt]);
  const open = standing.prompt === prompt && due;
  return { open, told: open ? standing.told : [], close: () => release(prompt) };
};
