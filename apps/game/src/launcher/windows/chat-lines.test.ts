import { expect, it, vi } from "vitest";

import { APP_LOOK } from "@/three/ui/ui-look";
import type { UiBox } from "@/three/ui/ui-node";

import { type ChatLine, chatLines } from "./chat-lines";

const line = (id: string, content: string): ChatLine => ({
  id,
  senderId: "0xa1d",
  content,
  place: null,
  isMuted: false,
});
const LINES = [line("m1", "@Maelis your army is at the gate"), line("m2", "write to ada@realms.test, Maelis")];
const drawn = (litId: string | null, lines = LINES, me = "Maelis") =>
  chatLines({
    lines,
    names: ["Maelis", "Aldric"],
    me,
    aspectByName: new Map([["aldric", 3]]),
    opened: null,
    open: vi.fn(),
    actionsOf: () => ({}),
    openLink: vi.fn(),
    readPlace: vi.fn(),
    call: null,
    litId,
    showQuoted: vi.fn(),
  }) as UiBox[];
const LIT = JSON.stringify({ width: 3, paint: { fill: APP_LOOK.tone.gold } }).slice(1, -1);
const litWords = (litId: string | null) => drawn(litId).map((box) => JSON.stringify(box).includes(LIT));

it("lights the words that name the player, and those a quote just showed", () => {
  expect([litWords(null), litWords("m2")]).toEqual([
    [true, false],
    [true, true],
  ]);
});

it("lights a message that names the player whatever the capitals", () => {
  const [box] = drawn(null, [line("m1", "@maelis hold")], "MAELIS");
  expect(JSON.stringify(box)).toContain(LIT);
});

it("draws a named player's word in their Aspect's colour", () => {
  const colours = JSON.stringify(drawn(null, [line("m1", "@Aldric hold")]));
  expect(colours).toContain(JSON.stringify(APP_LOOK.aspect[3]));
});
