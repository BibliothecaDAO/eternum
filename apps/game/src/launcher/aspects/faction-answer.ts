import { create } from "zustand";

import type { SeasonOpening } from "@/shell/season";

interface FactionAnswer {
  owner: string;
  opening: SeasonOpening;
  isRefused: boolean;
}

export const useFactionAnswer = create<{ held: FactionAnswer | null }>()(() => ({ held: null }));

export const awaitFactionAnswer = (owner: string, opening: SeasonOpening): void =>
  useFactionAnswer.setState({ held: { owner, opening, isRefused: false } });

export const holdFactionRefusal = (owner: string | null): void =>
  useFactionAnswer.setState(({ held }) => (held?.owner === owner ? { held: { ...held, isRefused: true } } : {}));

export const letFactionAnswerGo = (owner: string | null): void =>
  useFactionAnswer.setState(({ held }) => (held?.owner === owner ? { held: null } : {}));
