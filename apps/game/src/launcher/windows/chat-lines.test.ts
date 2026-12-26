import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setTouchScreen, setViewportWidth } from "@/shell/frame/test-viewport";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { APP_LOOK } from "@/three/ui/ui-look";
import type { UiBox } from "@/three/ui/ui-node";

import { words } from "@/ui/design-system/kit/words";

import { type ChatLine, chatLines, type LineActions } from "./chat-lines";

beforeEach(() => giveTestPageAnInterfaceSurface());
afterEach(() => {
  setTouchScreen(false);
  vi.unstubAllGlobals();
});

const line = (id: string, content: string): ChatLine => ({
  id,
  senderId: "0xa1d",
  content,
  place: null,
  isMuted: false,
});
const LINES = [line("m1", "@Maelis your army is at the gate"), line("m2", "write to ada@realms.test, Maelis")];
const drawn = (litId: string | null, lines = LINES, me = "Maelis", actions: LineActions = {}) =>
  chatLines({
    lines,
    names: ["Maelis", "Aldric"],
    me,
    aspectByName: new Map([["aldric", 3]]),
    opened: null,
    open: vi.fn(),
    actionsOf: () => actions,
    openLink: vi.fn(),
    readPlace: vi.fn(),
    call: null,
    litId,
    showQuoted: vi.fn(),
  }) as UiBox[];
const inkOf = (box: UiBox, word: string) => laidOutLines(box, 340).find(({ value }) => value === word)?.color;

it("lights the message a quote just showed, and no other", () => {
  const isLit = (litId: string | null) => drawn(litId).map(({ paint }) => paint?.fill !== undefined);
  expect([isLit(null), isLit("m2")]).toEqual([
    [false, false],
    [false, true],
  ]);
});

it("writes the player's own name in gold, whatever the capitals, and another's never", () => {
  const [own, other] = drawn(null, [line("m1", "@maelis hold"), line("m2", "@Aldric hold")], "MAELIS");
  expect([inkOf(own!, "@maelis"), inkOf(other!, "@Aldric")]).toEqual([APP_LOOK.tone.gold, APP_LOOK.aspect[3]]);
});

it("draws a named player's word in their Aspect's colour", () => {
  const colours = JSON.stringify(drawn(null, [line("m1", "@Aldric hold")]));
  expect(colours).toContain(JSON.stringify(APP_LOOK.aspect[3]));
});

it("keeps the name of who speaks and of who is quoted on one line, and tells the whole of each", () => {
  const [speaks, quoted] = ["AldricOfTheLongShore", "MaelisOfTheHighGates"];
  const from = { name: speaks, portraitUrl: null, aspect: null, sealed: false, gloryRank: undefined, time: "22:19" };
  const quote = { id: "m0", name: quoted, aspect: null, excerpt: "hold the gate" };
  const [box] = drawn(null, [{ ...line("m1", "yes"), from, quote } as ChatLine]);
  const names = laidOutLines(box!, 170).filter(({ value }) => [speaks, quoted].includes(value));
  expect(names.map(({ value, lines }) => [value, lines.length])).toEqual([
    [speaks, 1],
    [quoted, 1],
  ]);
});

it.each([
  ["a mouse", false, true],
  ["a finger, which could press what it never sees", true, false],
])("offers Reply on the line itself to %s", (_, isTouch, offered) => {
  setViewportWidth(1180);
  setTouchScreen(isTouch);
  const [box] = drawn(null, [line("m1", "hold")], "Maelis", { reply: vi.fn() });
  expect(laidOutLines(box!, 340).some(({ value }) => value === words.chat.reply)).toBe(offered);
});
