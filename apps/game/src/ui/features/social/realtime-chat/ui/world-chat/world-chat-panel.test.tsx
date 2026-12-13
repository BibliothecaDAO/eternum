// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** The game's players: four named, one who claimed no name, and the signed-in player, Maelis. */
const PLAYERS = vi.hoisted(() =>
  [
    [0xa1n, "Aldric"],
    [0xa2n, "Ada"],
    [0xa3n, "Corwin"],
    [0xa4n, "Maelis"],
    [0xa5n, null],
  ].map(([address, name]) => ({ address, entity: String(address), name, portrait: null })),
);
vi.mock("@/hooks/use-player-profile", () => ({
  usePlayers: () => PLAYERS,
  usePlayerNames: () => ({}),
}));
// Each sender by the name the server gave, with no portrait known yet (app-chat.test.tsx reads both through identity).
vi.mock("../../hooks/use-chat-people", () => ({
  useChatPeople: () => ({
    accountOf: () => null,
    nameOf: (_id: string, displayName: string) => displayName,
    portraitOf: () => null,
  }),
}));
vi.mock("@/play/navigation/open-place", () => ({ openOnMap: vi.fn() }));

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useRealtimeChatStore } from "../../model/store";
import type { WorldChatMessage } from "../../model/types";
import { ChatMapContext } from "../shared/use-chat-map";
import { WorldChatPanel } from "./world-chat-panel";
import { words } from "@/ui/design-system/kit/words";

/** The game around the room, as GameChatMap gives it: its named players, whom chat mentions in a game. */
const GAME_MAP = {
  selected: null,
  read: (place: { name: string; icon: never }) => ({ name: place.name, icon: place.icon, open: null, elsewhere: true }),
  realmOf: () => null,
  aspectOf: () => null,
  players: PLAYERS.flatMap((player) =>
    player.name
      ? [
          {
            name: player.name,
            portrait: `/portrait/${player.address}.png`,
            aspect: player.name === "Aldric" ? (3 as const) : player.name === "Maelis" ? (2 as const) : null,
          },
        ]
      : [],
  ),
};

const ZONE = "game:0x1:1";
const message = (id: string, from: string, content: string) =>
  ({
    id,
    zoneId: ZONE,
    sender: { playerId: `0x${id}`, displayName: from },
    content,
    createdAt: "2026-10-28T08:00:00.000Z",
  }) as WorldChatMessage;

let host: HTMLDivElement;
let root: Root;
const send = vi.fn(() => Promise.resolve());

/** The room, in a game (its players mentioned), or in the app (`inGame: false`), with the players online. */
const drawRoom = (messages: WorldChatMessage[], { inGame = true, online = [] as [string, string][] } = {}) => {
  const { actions } = useRealtimeChatStore.getState();
  useRealtimeChatStore.setState({
    connectionStatus: "connected",
    // The block list as the server answered it: nobody muted.
    blockList: { blocked: [], version: 0 },
    identity: { playerId: "0x7", displayName: "Maelis" },
    onlinePlayers: Object.fromEntries(
      online.map(([playerId, displayName]) => [
        playerId,
        { playerId, displayName, isOnline: true, isTypingInThreadIds: [] },
      ]),
    ),
    joinedZoneIds: [ZONE],
    activeZoneId: ZONE,
    worldZones: {
      [ZONE]: {
        zoneId: ZONE,
        messages,
        unreadCount: 0,
        hasMoreHistory: false,
        lastFetchedCursor: null,
        isFetchingHistory: false,
        pendingMessages: [],
      },
    },
    actions: { ...actions, joinZone: () => undefined, sendWorldMessage: send },
  });
  const room = <WorldChatPanel zoneId={ZONE} name="Global" />;
  act(() =>
    root.render(inGame ? <ChatMapContext.Provider value={GAME_MAP as never}>{room}</ChatMapContext.Provider> : room),
  );
};

const field = () => host.querySelector<HTMLInputElement>('input[aria-label="Message"]')!;
const listed = () => [...host.querySelectorAll(`[aria-label="${words.chat.mention}"] [role="option"]`)];
const names = () => listed().map((item) => item.textContent);

/** Types as a keyboard does: the field's whole new text, the caret at its end. */
const type = (text: string) =>
  act(() => {
    const input = field();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
    input.setSelectionRange(text.length, text.length);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const press = (key: string) =>
  act(() => {
    field().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: { user: { id: "u-7", name: "Maelis", image: null } },
  } as never);
  send.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it("lists the game's named players as an @ is typed, never the player themselves", () => {
  drawRoom([]);
  expect(field().getAttribute("aria-expanded")).toBe("false");
  type("@");
  expect(field().getAttribute("aria-expanded")).toBe("true");
  expect(names()).toEqual(["Ada", "Aldric", "Corwin"]);
  type("hello @al");
  expect(names()).toEqual(["Aldric"]);
  type("hello @x");
  expect(listed()).toEqual([]);
  // An address is no mention.
  type("ada@realms.test");
  expect(listed()).toEqual([]);
});

it("lists, in the app, the room's own speakers and the players online, never the player themselves", () => {
  drawRoom([message("b1", "Brannoc", "who is up for a Blitz?"), message("b2", "Brannoc", "anyone?")], {
    inGame: false,
    online: [
      ["0xc1", "Isolde"],
      ["0x7", "Maelis"],
    ],
  });
  type("@");
  expect(names()).toEqual(["Brannoc", "Isolde"]);
  type("hi @is");
  expect(names()).toEqual(["Isolde"]);
});

it("reads a shared place in the app's chat as inert, with the game it stands in, never as gone", () => {
  const shared = {
    ...message("p1", "Brannoc", "here"),
    metadata: {
      place: {
        kind: "structure",
        entityId: 42,
        game: { chainId: "0x1", gameId: 4, name: "Frontier 4" },
        name: "Moondeep",
        icon: "camp",
        at: 100,
      },
    },
  } as WorldChatMessage;
  drawRoom([shared], { inGame: false });
  const chip = host.querySelector<HTMLElement>('li[data-message-id="p1"] [data-place]')!;
  const press = chip.querySelector("button")!;
  expect(press.disabled).toBe(true);
  expect(press.textContent).toBe("Moondeep · in Frontier 4");
  expect(chip.textContent).toBe(press.textContent);
  expect(chip.hasAttribute("data-gone")).toBe(false);
});

it("writes the picked name into the message, and sends it as the plain text typed", async () => {
  drawRoom([]);
  type("hold the ridge @a");
  press("ArrowDown");
  // Enter picks the name: it does not send the message.
  press("Enter");
  expect(field().value).toBe("hold the ridge @Aldric ");
  expect(listed()).toEqual([]);
  expect(send).not.toHaveBeenCalled();
  type("hold the ridge @Aldric at dusk");
  expect(listed()).toEqual([]);
  await act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
  expect(send).toHaveBeenCalledWith(ZONE, { zoneId: ZONE, content: "hold the ridge @Aldric at dusk" });
});

it("tells assistive technology which player the arrows chose, the one Enter inserts, and clears it on Escape", () => {
  drawRoom([]);
  /** The player the field names as its active option, and which options say they are selected. */
  const active = () => document.getElementById(field().getAttribute("aria-activedescendant") ?? "")?.textContent;
  const selected = () => listed().filter((option) => option.getAttribute("aria-selected") === "true");
  act(() => field().focus());
  type("@");
  expect(host.querySelector(`[aria-label="${words.chat.mention}"]`)!.getAttribute("role")).toBe("listbox");
  expect(field().getAttribute("aria-controls")).toBe(host.querySelector('[role="listbox"]')!.id);
  expect(active()).toBe("Ada");
  press("ArrowDown");
  expect(active()).toBe("Aldric");
  expect(selected().map((option) => option.textContent)).toEqual(["Aldric"]);
  press("ArrowDown");
  press("ArrowDown");
  // Past the last name, back to the first.
  expect(active()).toBe("Ada");
  press("ArrowUp");
  expect(active()).toBe("Corwin");
  expect(document.activeElement).toBe(field());
  press("Enter");
  expect(field().value).toBe("@Corwin ");
  expect(send).not.toHaveBeenCalled();
  type("@Corwin and @a");
  expect(active()).toBe("Ada");
  press("Escape");
  expect(field().getAttribute("aria-expanded")).toBe("false");
  expect(field().hasAttribute("aria-activedescendant")).toBe(false);
  expect(field().hasAttribute("aria-controls")).toBe(false);
});

it("picks a name with a press, the keyboard staying in the field, and Escape puts the list away", () => {
  drawRoom([]);
  type("@co");
  const corwin = listed()[0]!;
  const down = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  corwin.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  act(() => (corwin as HTMLButtonElement).click());
  expect(field().value).toBe("@Corwin ");
  type("@Corwin and @a");
  expect(names()).toEqual(["Ada", "Aldric"]);
  press("Escape");
  expect(listed()).toEqual([]);
  expect(field().getAttribute("aria-expanded")).toBe("false");
});

it("draws a mention of a player as their name, and marks a message that mentions the player for them", () => {
  drawRoom([
    message("1", "Corwin", "@Aldric hold the ridge"),
    message("2", "Ada", "@maelis your army is at the gate"),
    message("3", "Aldric", "write to ada@realms.test, Maelis"),
  ]);
  // Each message's row, after the date's separator.
  const rows = [...host.querySelectorAll("li[data-message-id]")];
  const mention = (row: Element) => [...row.querySelectorAll("[data-mention]")].map((m) => m.textContent);
  expect(mention(rows[0]!)).toEqual(["@Aldric"]);
  expect(rows[0]!.querySelector('[data-mention="Aldric"] .ui-aspect-name')?.getAttribute("data-aspect")).toBe("3");
  expect(rows[0]!.hasAttribute("data-mentions-me")).toBe(false);
  type("@Al");
  const optionName = host.querySelector<HTMLElement>('[role="listbox"] [role="option"] .ui-aspect-name')!;
  expect(optionName.textContent).toBe("Aldric");
  expect(optionName.getAttribute("data-aspect")).toBe("3");
  expect(mention(rows[1]!)).toEqual(["@maelis"]);
  expect(rows[1]!.hasAttribute("data-mentions-me")).toBe(true);
  expect(rows[1]!.querySelector('[data-mention="Maelis"]')!.className).toContain("text-hud-gold");
  expect(rows[1]!.querySelector('[data-mention="Maelis"] .ui-aspect-name')).toBeNull();
  expect(mention(rows[2]!)).toEqual([]);
  expect(rows[2]!.hasAttribute("data-mentions-me")).toBe(false);
  // The words stay as typed, under their sender's name.
  expect(rows.map((row) => row.querySelector("[data-message-words]")?.textContent)).toEqual([
    "@Aldric hold the ridge",
    "@maelis your army is at the gate",
    "write to ada@realms.test, Maelis",
  ]);
  expect(rows.map((row) => row.querySelector("p button")?.textContent)).toEqual(["Corwin", "Ada", "Aldric"]);
});

it("gives the chat message scroller top padding and a top fade mask so scrolled lines do not slice against the header", () => {
  drawRoom([message("1", "Corwin", "Hold the ridge")]);
  const scroller = host.querySelector<HTMLElement>(".chat-message-scroller")!;
  expect(scroller).not.toBeNull();
  const style = window.getComputedStyle(scroller);
  expect(style.paddingTop).not.toBe("");
  expect(style.paddingTop).not.toBe("0px");
  expect(style.maskImage).toContain("linear-gradient");
});

it("says when a timed-out player can write again, and why, in place of the field, which comes back at the end", () => {
  vi.useFakeTimers();
  try {
    drawRoom([message("1", "Aldric", "hold the ford")]);
    act(() => useRealtimeChatStore.setState({ timedOutUntil: Date.now() + 23 * 3_600_000 }));
    expect(field()).toBeNull();
    const told = () => host.querySelector('[role="status"]')?.textContent;
    expect(told()).toBe(`${words.chat.writeAgainIn("23h")}${words.chat.timeoutReason}`);
    expect(host.textContent).toContain("hold the ford");
    act(() => vi.advanceTimersByTime(22 * 3_600_000));
    expect(told()).toContain(words.chat.writeAgainIn("1h"));
    act(() => vi.advanceTimersByTime(3_600_000));
    expect(told()).toBeUndefined();
    expect(field()).not.toBeNull();
  } finally {
    act(() => useRealtimeChatStore.setState({ timedOutUntil: null }));
    vi.useRealTimers();
  }
});

it("puts a reply away when the message it answers is deleted", () => {
  drawRoom([message("1", "Aldric", "hold the ford")]);
  act(() => [...host.querySelectorAll("button")].find(({ textContent }) => textContent === words.chat.reply)!.click());
  expect(host.querySelector(`[aria-label="${words.chat.cancelReply}"]`)).not.toBeNull();
  act(() => useRealtimeChatStore.setState({ removedMessageIds: ["1"] }));
  expect(host.querySelector(`[aria-label="${words.chat.cancelReply}"]`)).toBeNull();
});
