import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";

import { patchNotes } from "../generated/patch-notes";
import { frontierChanges, frontierNotes, hasReadNewestNote, markNewestNoteRead } from "./newest-note";
import type { PatchChange } from "./patch-note";

const noteOf = (date: string) => patchNotes.find((note) => note.date === date)!;

describe("the notes a Frontier player reads", () => {
  it("are none for a note that changed only Blitz and Eternum", () => {
    const note = noteOf("2026-06-05");
    expect([note.modes.blitz.length + note.modes.eternum.length > 0, frontierChanges(note)]).toEqual([true, []]);
  });

  it("leave out Blitz and Eternum changes in a note that mixes modes", () => {
    const note = noteOf("2026-10-29");
    const shown = frontierChanges(note);
    const otherModes: readonly PatchChange[] = [...note.modes.blitz, ...note.modes.eternum];
    const fromOtherModes = shown.filter((change) => otherModes.includes(change));
    expect([note.modes.blitz.length > 0, fromOtherModes, shown.length]).toEqual([
      true,
      [],
      note.modes.all.length + note.modes.frontier.length,
    ]);
  });

  it("count the newest Frontier note read, so a newer note for other modes alone never asks to be read", () => {
    localStorage.clear();
    expect(hasReadNewestNote()).toBe(false);
    markNewestNoteRead();
    const stored = Object.keys(localStorage).map((key) => localStorage.getItem(key));
    expect([stored, hasReadNewestNote()]).toEqual([[frontierNotes[0]!.date], true]);
  });

  it("are browsed newest first, leaving out a note with no Frontier change", () => {
    const dates = frontierNotes.map((note) => note.date);
    expect([dates.includes("2026-06-05"), dates.includes("2026-10-29")]).toEqual([false, true]);
    expect(dates).toEqual(dates.toSorted().reverse());
    expect(nonEmpty(frontierNotes).every((note) => frontierChanges(note).length > 0)).toBe(true);
  });
});
