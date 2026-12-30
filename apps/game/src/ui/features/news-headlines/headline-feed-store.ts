import { create } from "zustand";
import type { ThemedHeadline } from "./headline-types";
export const useHeadlineFeedStore = create<{
  headlines: ThemedHeadline[];
  publish: (headline: ThemedHeadline) => void;
}>()((set) => ({
  headlines: [],
  publish: (headline) =>
    set((state) =>
      state.headlines.some((row) => row.id === headline.id)
        ? state
        : { headlines: [...state.headlines, headline].slice(-100) },
    ),
}));

const MILESTONE_MS = 60_000;

export function standingMilestones(headlines: ThemedHeadline[], now: number): ThemedHeadline[] {
  return headlines.filter((headline) => now - headline.timestamp < MILESTONE_MS).toReversed();
}
