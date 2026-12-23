import { whatsNewLine } from "@realms-world/identity";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { seeLine, useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

import { useOpeningOwner } from "../standing-prompts";

import { patchNotes } from "../generated/patch-notes";
import type { PatchMode, PatchNote } from "./patch-note";

const FRONTIER_SECTIONS: readonly PatchMode[] = ["all", "frontier"];

const changesFrontier = (note: PatchNote): boolean => FRONTIER_SECTIONS.some((mode) => note.modes[mode].length > 0);

export const frontierNotes: readonly PatchNote[] = patchNotes.filter(changesFrontier);

const newestNote: PatchNote = frontierNotes[0]!;

export const NEWEST_NOTE_LINE = whatsNewLine(newestNote.date);

const dayMade = (createdAt: string | null | undefined): string =>
  new Date(createdAt ?? Date.now()).toISOString().slice(0, 10);

export const useIsNewestNoteNews = (): boolean => {
  const identity = useIdentitySession();
  return identity.status !== "signed-in" || newestNote.date >= dayMade(identity.session.user.createdAt);
};

export const useNewestNoteRead = (): boolean => {
  useOpeningOwner();
  const isNews = useIsNewestNoteNews();
  const isSeen = useOpeningStore((opening) => opening.seen.has(NEWEST_NOTE_LINE));
  return isSeen || !isNews;
};

export const markNewestNoteRead = (): Promise<void> => seeLine(NEWEST_NOTE_LINE);
