import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";
import {
  ALDRIC,
  ChatSocket,
  listed,
  ME,
  openChatServer,
  sentAtMinute,
  THREAD,
  welcome,
  whispered,
} from "@/testing/chat-server";
import { chatActions, openChatWindow, startChat } from "@/testing/chat-window-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { stateSettles } from "@/testing/settles";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

const MINE = whispered("d1", ME, "how goes the ruin?", 1);
const THEIRS = whispered("d2", ALDRIC, "are you there", 30);
const LATER = whispered("d3", ALDRIC, "dawn it is", 40);
const { global, messages } = { global: words.chat.globalRoom, messages: words.chat.messages };

let server: ReturnType<typeof openChatServer>;
let player: ReturnType<typeof signInTestPlayer>;
let chat: Awaited<ReturnType<typeof openChatWindow>>;

beforeEach(() => {
  server = openChatServer();
  server.conversation = () => ({ messages: [THEIRS, MINE], nextCursor: null });
  player = signInTestPlayer();
});
afterEach(async () => {
  await chat.close();
  player.leave();
  server.close();
  vi.restoreAllMocks();
});

const start = async (unread: number, last = THEIRS) => {
  chat = await openChatWindow(server, listed(unread, last));
};
const receipts = (inbox = server.inbox()) =>
  inbox.sent.filter(({ type }) => type === "direct:read").map(({ payload }) => payload!.messageId);
const arrives = (line: ReturnType<typeof whispered>, unread: number) =>
  server.inbox().receive({ type: "direct:message", message: line, thread: listed(unread, line).thread });
const recounted = (unread: number, last = THEIRS) =>
  server.inbox().receive({ type: "direct:thread", thread: listed(unread, last).thread });
const openConversation = async () => {
  await chat.press(messages);
  await openListed();
};
const openListed = () => act(async () => chatActions().openConversation(ALDRIC));
const back = () => chat.press(words.close);

describe("Messages from the server, on a client that starts empty", () => {
  it("lists a conversation written while the player was away, opens it from its row, reads it and answers it", async () => {
    await start(1);
    expect(chat.tabs()).toEqual([global, `${messages}1`]);
    await chat.press(messages);
    expect(chat.text()).toContain(THEIRS.content);
    await act(async () =>
      [...chat.dialog()!.querySelectorAll("button")]
        .find(({ parentElement }) => parentElement?.textContent?.includes(THEIRS.content))!
        .click(),
    );
    expect(chat.lineIds()).toEqual(["d1", "d2"]);
    expect(receipts()).toEqual(["d2"]);
    const field = `${words.chat.message} ${chat.title()}`;
    await chat.type(field, "yes, at dawn");
    await chat.press(words.chat.send);
    expect(server.inbox().sent.at(-1)).toMatchObject({
      type: "direct:message",
      payload: { recipientId: ALDRIC, content: "yes, at dawn" },
    });
    expect(chat.field(field)!.value).toBe("");
  });

  it("keeps the tabs over an open conversation, and Messages goes back to the list", async () => {
    await start(0);
    await openConversation();
    expect(chat.title()).not.toBe(words.chat.chat);
    expect(chat.tabs()).toEqual([global, messages]);
    await chat.press(messages);
    expect(chat.title()).toBe(words.chat.chat);
    expect(chat.lineIds()).toEqual([]);
    expect(chat.text()).toContain(THEIRS.content);
  });

  it("keeps a conversation already read across a reload: nothing unread, and nothing to tell on opening", async () => {
    await start(0);
    expect(chat.tabs()).toEqual([global, messages]);
    await openConversation();
    expect(chat.lineIds()).toEqual(["d1", "d2"]);
    expect(receipts()).toEqual([]);
  });

  it("opens Global alone: the game room the handshake allows, but the player is not shown, never opens", async () => {
    await start(0);
    expect(ChatSocket.made.map(({ path }) => path).filter((path) => path.includes("rooms"))).toEqual([
      `/api/chat/rooms/${GLOBAL_CHAT_CHANNEL_ID}`,
    ]);
  });

  it("tells the server once that a message arriving in the open conversation is read", async () => {
    await start(1);
    await openConversation();
    await recounted(0);
    await arrives(LATER, 1);
    expect(receipts()).toEqual(["d2", "d3"]);
    await act(async () => chatActions().markThreadAsRead(THREAD));
    expect(receipts()).toEqual(["d2", "d3"]);
  });

  it("takes nothing from a socket replaced since", async () => {
    await start(0);
    const old = server.inbox();
    await startChat(server);
    await old.receive(welcome(listed(3, THEIRS)));
    expect(useRealtimeChatStore.getState().dmThreads).toEqual({});
    expect(chat.tabs()).toEqual([global, messages]);
  });
});

describe("unread is the server's count, whatever part of the conversation the client holds", () => {
  it("clears 60 unread read through a first page of 50, and stays clear on a reconnect", async () => {
    const older = Array.from({ length: 49 }, (_, i) => ({
      ...whispered(`older-${i}`, ALDRIC, `older ${i}`, 2),
      createdAt: sentAtMinute(2, i),
    }));
    server.conversation = () => ({ messages: [...older, THEIRS].reverse(), nextCursor: older[0]!.createdAt });
    await start(60);
    expect(chat.tabs()).toEqual([global, `${messages}60`]);
    await openConversation();
    expect(chat.lineIds().at(-1)).toBe("d2");
    expect(receipts()).toEqual(["d2"]);
    await recounted(0);
    await back();
    expect(chat.tabs()).toEqual([global, messages]);
    await server.inbox().receive(welcome(listed(0, THEIRS)));
    expect(chat.tabs()).toEqual([global, messages]);
  });

  it("counts 211 unread over the 200 lines it keeps, then none once read", async () => {
    await start(1);
    const live = Array.from({ length: 210 }, (_, i) => ({
      ...whispered(`live-${i}`, ALDRIC, `live ${i}`, 31),
      createdAt: sentAtMinute(31, i),
    }));
    await server.inbox().receive(
      ...live.map((line, i) => ({
        type: "direct:message",
        message: line,
        thread: listed(2 + i, line).thread,
      })),
    );
    expect(useRealtimeChatStore.getState().dmThreads[THREAD]!.messages).toHaveLength(200);
    expect(chat.tabs()).toEqual([global, `${messages}211`]);
    await openConversation();
    expect(receipts()).toEqual(["live-209"]);
    await recounted(0, live.at(-1));
    await back();
    expect(chat.tabs()).toEqual([global, messages]);
    expect(chat.text()).toContain("live 209");
  });

  it("clears when the player reads on another device, which this one then tells nothing", async () => {
    await start(1);
    await recounted(0);
    expect(chat.tabs()).toEqual([global, messages]);
    expect(receipts()).toEqual([]);
  });

  it("keeps a line that came just before leaving unread until the server answers the read", async () => {
    await start(1);
    await openConversation();
    await recounted(0);
    await arrives(LATER, 1);
    await back();
    expect(chat.tabs()).toEqual([global, `${messages}1`]);
    await recounted(0, LATER);
    expect(chat.tabs()).toEqual([global, messages]);
  });

  it("takes a reconnect's handshake as it stands: a line that came while away, unread", async () => {
    await start(0);
    await server.inbox().receive(welcome(listed(1, LATER)));
    expect(chat.tabs()).toEqual([global, `${messages}1`]);
    await chat.press(messages);
    expect(chat.text()).toContain(LATER.content);
  });
});

describe("the read reaches the server", () => {
  it("tells it again on the next connection when the one before dropped before the server took it", async () => {
    await start(1);
    await openConversation();
    const first = server.inbox();
    expect(receipts(first)).toEqual(["d2"]);
    await act(async () => first.drop());
    await stateSettles(() => expect(server.inbox()).not.toBe(first));
    await act(async () => server.inbox().open());
    await server.inbox().receive(welcome(listed(1, THEIRS)));
    expect(receipts()).toEqual(["d2"]);
    await back();
    await openListed();
    expect(receipts()).toEqual(["d2"]);
  });

  it("reads the other player's lines a history page brings, when the last line is the player's own", async () => {
    const ownLast = whispered("d3", ME, "I am back", 40);
    server.conversation = () => ({ messages: [ownLast, THEIRS, MINE], nextCursor: null });
    await start(1, ownLast);
    await openConversation();
    expect(chat.lineIds()).toEqual(["d1", "d2", "d3"]);
    expect(receipts()).toEqual(["d2"]);
    await recounted(0, ownLast);
    await back();
    expect(chat.tabs()).toEqual([global, messages]);
  });

  it("offers a conversation's history again after its first read failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let fails = true;
    server.conversation = () => (fails ? "fails" : { messages: [THEIRS, MINE], nextCursor: null });
    await start(1);
    await openConversation();
    expect(chat.text()).toContain(words.chat.historyUnavailable);
    expect(chat.lineIds()).toEqual(["d2"]);
    fails = false;
    await chat.press(words.tryAgain);
    expect(chat.lineIds()).toEqual(["d1", "d2"]);
    expect(chat.text()).not.toContain(words.chat.historyUnavailable);
  });
});
