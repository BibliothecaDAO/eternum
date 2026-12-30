import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";
import { ALDRIC, CORWIN, ME, openChatServer, said } from "@/testing/chat-server";
import { chatActions, openChatWindow } from "@/testing/chat-window-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

import { useComposer } from "./use-composer";

const ALDRICS = [ALDRIC, "Aldric"] as const;
const CORWINS = [CORWIN, "Corwin"] as const;
const DOCS = "https://docs.realms.party/frontier/expedition";
const VIDEO = "https://www.youtube.com/watch?v=abc";
const FIELD = `${words.chat.message} ${words.chat.globalRoom}`;
const LINES = [
  said("m1", ALDRICS, "does exploring give labor?", 1),
  said("m2", ALDRICS, "or only the camps?", 2),
  said("m3", CORWINS, "sent 1,200 knights, 3,046 left at home", 3),
  said("m4", CORWINS, "both do", 4, {
    replyTo: { id: "m1", playerId: ALDRIC, excerpt: "does exploring give labor?" },
  }),
  said("m5", ALDRICS, `read ${DOCS} and ${VIDEO}`, 20),
];

let server: ReturnType<typeof openChatServer>;
let player: ReturnType<typeof signInTestPlayer>;
let chat: Awaited<ReturnType<typeof openChatWindow>>;

beforeEach(async () => {
  server = openChatServer();
  server.room = () => ({ messages: LINES.toReversed(), nextCursor: null });
  player = signInTestPlayer();
  chat = await openChatWindow(server);
});
afterEach(async () => {
  await chat.close();
  player.leave();
  server.close();
  vi.restoreAllMocks();
});

const portraitOf = (id: string) => chat.message(id).querySelector("button[aria-label]")?.getAttribute("aria-label");
const pressIn = (id: string, word: string) =>
  act(async () =>
    [...chat.message(id).querySelectorAll("button")]
      .findLast(({ textContent }) => textContent?.includes(word))!
      .click(),
  );
const reply = async (id: string) => {
  await chat.openMessage(id);
  await pressIn(id, words.chat.reply);
};
const send = async (content: string) => {
  await chat.type(FIELD, content);
  await chat.press(words.chat.send);
};

it("draws a sender's run under one name, and starts a run for a new sender, a gap and a reply", () => {
  expect(["m1", "m2", "m3", "m4", "m5"].map(portraitOf)).toEqual(["Aldric", undefined, "Corwin", "Corwin", "Aldric"]);
  expect(chat.message("m3").textContent).toContain("sent 1,200 knights, 3,046 left at home");
});

it("names who a reply answers as their own message does", () => {
  expect(chat.message("m4").querySelectorAll("button")[1]!.textContent).toBe("Aldricdoes exploring give labor?");
});

it("answers a message with its words over the field, sends the reply, and leaves the field free", async () => {
  await reply("m2");
  expect(chat.button(words.chat.cancelReply)).toBeDefined();
  await send("only the camps");
  expect(server.published()).toEqual([
    {
      content: "only the camps",
      zoneId: GLOBAL_CHAT_CHANNEL_ID,
      metadata: { replyTo: { id: "m2", playerId: ALDRIC, excerpt: "or only the camps?" } },
    },
  ]);
  expect(chat.button(words.chat.cancelReply)).toBeUndefined();
  expect(chat.field(FIELD)!.value).toBe("");
});

const HISTORY = Array.from({ length: 50 }, (_, index) =>
  said(`h${index}`, index % 2 ? CORWINS : ALDRICS, `line ${index}`, index),
);
const idsFrom = (index: number) => HISTORY.slice(index).map(({ id }) => id);
const openFullRoom = async (...later: ReturnType<typeof said>[]) => {
  await chat.close();
  server.asked = [];
  server.room = (cursor) =>
    cursor
      ? { messages: LINES.toReversed(), nextCursor: null }
      : { messages: [...later, ...HISTORY.toReversed()], nextCursor: "h0" };
  chat = await openChatWindow(server);
};
const olderAsked = () => server.asked.flatMap(({ cursor }) => cursor ?? []);
const scrollUp = () =>
  act(async () => {
    const line = chat.message(chat.lineIds()[0]!);
    const finger = (type: string, clientY: number) =>
      line.dispatchEvent(
        Object.assign(new MouseEvent(type, { bubbles: true, clientX: 180, clientY }), {
          pointerId: 1,
          pointerType: "touch",
        }),
      );
    finger("pointerdown", 400);
    finger("pointermove", 420);
    finger("pointermove", 3_000);
    finger("pointercancel", 3_000);
  });

it("draws a full room's newest lines first, then its older ones as the player scrolls up, then asks for more", async () => {
  await openFullRoom();
  const opened = chat.lineIds();
  expect(opened.length).toBeLessThan(25);
  expect(opened).toEqual(idsFrom(50 - opened.length));
  await scrollUp();
  const scrolled = chat.lineIds();
  expect(scrolled.length).toBeGreaterThan(opened.length);
  expect(scrolled).toEqual(idsFrom(50 - scrolled.length));
  expect(olderAsked()).toEqual([]);
  while (chat.lineIds()[0] !== "h0" && chat.lineIds()[0] !== "m1") await scrollUp();
  await scrollUp();
  expect(olderAsked()).toEqual(["h0"]);
});

it("draws back to an older line a reply answers, when its quote is pressed", async () => {
  const answer = said("answer", CORWINS, "found it", 55, {
    replyTo: { id: "h3", playerId: CORWIN, excerpt: "line 3" },
  });
  await openFullRoom(answer);
  expect(chat.lineIds()).not.toContain("h3");
  await pressIn("answer", "line 3");
  expect(chat.lineIds()).toEqual([...idsFrom(3), "answer"]);
});

it("puts a reply away with its cross, and sends what follows as a plain message", async () => {
  await reply("m2");
  await chat.press(words.chat.cancelReply);
  await send("hello");
  expect(server.published()).toEqual([{ content: "hello", zoneId: GLOBAL_CHAT_CHANNEL_ID }]);
});

it("puts a reply away when the message it answers is deleted", async () => {
  await reply("m2");
  expect(chat.button(words.chat.cancelReply)!.disabled).toBe(false);
  await server.roomSocket().receive({ type: "world:removed", zoneId: GLOBAL_CHAT_CHANNEL_ID, messageIds: ["m2"] });
  expect(chat.lineIds()).toEqual(["m1", "m3", "m4", "m5"]);
  expect(chat.button(words.chat.cancelReply)).toBeUndefined();
});

it("offers a player's Message and Mute under their message alone, and closes on a second press", async () => {
  const offered = (id: string) =>
    [words.chat.reply, words.chat.message, words.chat.mute].filter((word) =>
      [...chat.message(id).querySelectorAll("button")].some(({ textContent }) => textContent === word),
    );
  await chat.openMessage("m1");
  expect(offered("m1")).toEqual([words.chat.reply, words.chat.message, words.chat.mute]);
  await act(async () => chat.message("m3").querySelector<HTMLButtonElement>('[aria-label="Corwin"]')!.click());
  expect([offered("m1"), offered("m3").length]).toEqual([[words.chat.reply], 3]);
  await act(async () => chat.message("m3").querySelector<HTMLButtonElement>('[aria-label="Corwin"]')!.click());
  expect(offered("m3")).toEqual([words.chat.reply]);
});

it("opens a Realms link at once, and asks before any other, its whole address shown", async () => {
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  await pressIn("m5", "docs.realms.party");
  expect(opened.mock.calls.map(([url]) => String(url))).toEqual([DOCS]);
  await pressIn("m5", "youtube.com");
  expect(chat.title()).toBe(words.chat.leavingRealms);
  expect(chat.text()).toContain(VIDEO);
  await chat.press(words.cancel);
  expect(opened).toHaveBeenCalledOnce();
  await pressIn("m5", "youtube.com");
  await chat.press(words.chat.open);
  expect(opened.mock.calls.map(([url]) => String(url))).toEqual([DOCS, VIDEO]);
});

it("offers the players who spoke or are online after an @, never the player, and none in an address", async () => {
  await server.inbox().receive({
    type: "presence:update",
    player: { playerId: "0xc1", displayName: "Isolde", isOnline: true, isTypingInThreadIds: [] },
  });
  const names = () => [...chat.dialog()!.querySelectorAll('[role="option"]')].map(({ textContent }) => textContent);
  await chat.type(FIELD, "@");
  expect(names()).toEqual(["Aldric", "Corwin", "Isolde"]);
  await chat.type(FIELD, "hi @is");
  expect(names()).toEqual(["Isolde"]);
  await chat.type(FIELD, "ada@realms.test");
  expect(names()).toEqual([]);
});

it("says when a timed-out player can write again, and why, in place of the field", async () => {
  await act(async () => useRealtimeChatStore.setState({ timedOutUntil: Date.now() + 23 * 3_600_000 }));
  expect(chat.field(FIELD)).toBeNull();
  expect(chat.text()).toContain(words.chat.writeAgainIn("23h"));
  expect(chat.text()).toContain(words.chat.timeoutReason);
  await act(async () => useRealtimeChatStore.setState({ timedOutUntil: null }));
  expect(chat.field(FIELD)!.disabled).toBe(false);
});

it("keeps the lines and says in the field that chat is reconnecting, until the room is back as it now stands", async () => {
  await chat.type(FIELD, "both of us");
  await act(async () => server.roomSocket().drop());
  expect(chat.lineIds()).toEqual(["m1", "m2", "m3", "m4", "m5"]);
  expect([chat.field(FIELD)!.disabled, chat.field(FIELD)!.value]).toEqual([true, ""]);

  const missed = said("m6", CORWINS, "while you were away", 21);
  server.room = () => ({ messages: [missed, ...LINES.toReversed().filter(({ id }) => id !== "m2")], nextCursor: null });
  const dropped = server.roomSocket();
  await act(async () => useRealtimeChatStore.getState().client!.reconnectNow());
  expect(server.roomSocket()).not.toBe(dropped);
  await server.join();
  expect(chat.lineIds()).toEqual(["m1", "m3", "m4", "m5", "m6"]);
  expect([chat.field(FIELD)!.disabled, chat.field(FIELD)!.value]).toEqual([false, "both of us"]);
});

it.each([
  [true, words.offlineBanner.reconnecting],
  [false, FIELD],
])("writes in the empty field what it waits for (away: %s)", (away, written) => {
  let drawn: unknown;
  const Field = () => {
    drawn = useComposer({
      conversation: "nowhere",
      to: words.chat.globalRoom,
      players: [],
      disabled: away,
      away,
      answered: null,
      forgetAnswered: () => {},
      send: async () => {},
    })();
    return null;
  };
  renderToStaticMarkup(<Field />);
  expect(JSON.stringify(drawn)).toContain(`"placeholder":{"text":"${written}"`);
});

it("says chat is loading, not unavailable, while the first connection is on its way", async () => {
  await act(async () => {
    chatActions().resetClient();
    chatActions().initializeClient({ baseUrl: window.location.origin, rooms: [GLOBAL_CHAT_CHANNEL_ID], playerId: ME });
  });
  expect(chat.text()).toContain(words.chat.loading);
  expect(chat.text()).not.toContain(words.chat.unavailableLine);
});

it("reads a shared place outside a game as inert, with the game it stands in", async () => {
  const game = { chainId: "0x1", gameId: 4, name: "Frontier 4" };
  const place = { kind: "structure", entityId: 42, game, name: "Moondeep", icon: "camp", at: 100 };
  await server.says(said("p1", ALDRICS, "here", 30, { place }));
  expect([chat.chip("p1").textContent, chat.chip("p1").disabled]).toEqual(["Moondeep", true]);
  expect(chat.message("p1").textContent).toContain(`${words.chat.inGame} ${game.name}`);
  expect(chat.message("p1").textContent).not.toContain(words.chat.placeGone);
});
