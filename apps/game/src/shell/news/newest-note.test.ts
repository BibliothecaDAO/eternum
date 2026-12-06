import { describe, expect, it } from "vitest";

import { patchNotes } from "../generated/patch-notes";
import { leadingFrontierChanges } from "./newest-note";
import type { PatchChange } from "./patch-note";

const noteOf = (date: string) => patchNotes.find((note) => note.date === date)!;

describe("the changes a Frontier player is shown first", () => {
  it("are none for a note that changed only Blitz and Eternum", () => {
    const note = noteOf("2026-06-05");
    expect([note.modes.blitz.length + note.modes.eternum.length > 0, leadingFrontierChanges(note)]).toEqual([true, []]);
  });

  it("leave out Blitz and Eternum changes in a note that mixes modes", () => {
    const note = noteOf("2026-10-29");
    const shown = leadingFrontierChanges(note);
    const otherModes: readonly PatchChange[] = [...note.modes.blitz, ...note.modes.eternum];
    const fromOtherModes = shown.filter((change) => otherModes.includes(change));
    expect([note.modes.blitz.length > 0, fromOtherModes, shown.length]).toEqual([true, [], 3]);
  });
});
