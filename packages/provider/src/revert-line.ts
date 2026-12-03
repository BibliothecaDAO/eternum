import { CONTRACT_REASON_WORDS, REVERT_WORDS } from "@bibliothecadao/types";

const reasonIn = (revert: string): string => ([...revert.matchAll(/"([^"]+)"/g)].at(-1)?.[1] ?? revert).trim();

export const revertLine = (revert: string | undefined): string =>
  (revert !== undefined && CONTRACT_REASON_WORDS[reasonIn(revert)]) || REVERT_WORDS.refused;

export const isStaleReleaseRevert = (revert: string | undefined): boolean =>
  revert !== undefined && revertLine(revert) === REVERT_WORDS.staleRelease;

export const contractReasonOf = (error: unknown): string | undefined => {
  const raw = error instanceof Error ? (error as Error & { rawRevertReason?: unknown }).rawRevertReason : undefined;
  return typeof raw === "string" ? reasonIn(raw) : undefined;
};
