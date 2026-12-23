import { whatsNewLine } from "@realms-world/identity";
import { expect, it } from "vitest";

import { patchNotes } from "../generated/patch-notes";
import { NEWEST_NOTE_LINE } from "./newest-note";

it("asks to be read once per newest note that changed Frontier, never for one of other modes alone", () => {
  const [newest] = patchNotes.filter(({ modes }) => modes.all.length + modes.frontier.length > 0);
  expect(NEWEST_NOTE_LINE).toBe(whatsNewLine(newest!.date));
});
