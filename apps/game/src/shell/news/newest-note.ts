import { patchNotes } from "../generated/patch-notes";
import { PATCH_KINDS, type PatchChange, type PatchMode, type PatchNote } from "./patch-note";

const READ_KEY = "realms.read-patch-note";
const SHOWN_CHANGES = 4;
const FRONTIER_SECTIONS: readonly PatchMode[] = ["all", "frontier"];

export const newestNote: PatchNote = patchNotes[0]!;

export const hasReadNewestNote = (): boolean => {
  try {
    return localStorage.getItem(READ_KEY) === newestNote.date;
  } catch {
    return false;
  }
};

export const markNewestNoteRead = (): void => {
  try {
    localStorage.setItem(READ_KEY, newestNote.date);
  } catch {
    return;
  }
};

export const leadingFrontierChanges = (note: PatchNote): PatchChange[] =>
  PATCH_KINDS.flatMap((kind) =>
    FRONTIER_SECTIONS.flatMap((mode) => note.modes[mode].filter((change) => change.kind === kind)),
  ).slice(0, SHOWN_CHANGES);
