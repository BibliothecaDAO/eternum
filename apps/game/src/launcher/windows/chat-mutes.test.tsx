import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { GLOBAL_CHAT_CHANNEL_ID } from "@bibliothecadao/types";

import { AudioManager } from "@/audio/core/AudioManager";
import { ALDRIC, CORWIN, DAGNA, listed, openChatServer, said, whispered } from "@/testing/chat-server";
import { chatActions, openChatWindow, startChat } from "@/testing/chat-window-page";
import { settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { words } from "@/ui/design-system/kit/words";
import { useEventFeedStore } from "@/ui/features/event-feed/event-feed-store";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

const ALDRICS = [ALDRIC, "Aldric"] as const;
const CORWINS = [CORWIN, "Corwin"] as const;
const FIRST = said("m1", ALDRICS, "gg on the spire", 1);
const SECOND = said("m2", ALDRICS, "merge armies tomorrow?", 2);
const THIRD = said("m3", CORWINS, "the camps are where the labor is", 3);
const WHISPER = whispered("d1", DAGNA, "see you at dawn", 0, DAGNA);
const { globalRoom: global, mute, unmute, muted } = words.chat;

let server: ReturnType<typeof openChatServer>;
let player: ReturnType<typeof signInTestPlayer>;
let chat: Awaited<ReturnType<typeof openChatWindow>>;
let heard: MockInstance<AudioManager["play"]>;

beforeEach(() => {
  server = openChatServer();
  server.room = () => ({ messages: [THIRD, SECOND, FIRST], nextCursor: null });
  server.conversation = () => ({ messages: [WHISPER], nextCursor: null });
  player = signInTestPlayer();
  useEventFeedStore.getState().dismiss();
  heard = vi.spyOn(AudioManager.getInstance(), "play");
});
afterEach(async () => {
  await chat.close();
  player.leave();
  server.close();
  vi.restoreAllMocks();
});

const start = async () => {
  chat = await openChatWindow(server, listed(0, WHISPER));
};
const mutes = () => useRealtimeChatStore.getState().blockList;
const offers = (word: string) =>
  [...chat.dialog()!.querySelectorAll("button")].some(({ textContent }) => textContent === word);
const pressExactly = (word: string) =>
  act(async () =>
    [...chat.dialog()!.querySelectorAll("button")].find(({ textContent }) => textContent === word)!.click(),
  );
const away = () => act(async () => chatActions().setShellOpen(false));
const openDagna = () => act(async () => chatActions().openConversation(DAGNA));
const muteDagna = async () => {
  await openDagna();
  await chat.openMessage(WHISPER.id);
  await pressExactly(mute);
};
const showMessages = () => act(async () => chatActions().showMessages());
const showGlobal = () => chat.press(global);
const holdsDagnaMuted = () => {
  expect(server.blocked).toEqual([DAGNA]);
  expect(mutes()).toEqual({ blocked: [DAGNA], version: server.version });
  expect(chat.text()).toContain(muted);
  expect(chat.text()).not.toContain(WHISPER.content);
  expect(offers(unmute)).toBe(true);
};
const holdsNobodyMuted = () => {
  expect(server.blocked).toEqual([]);
  expect(mutes()?.blocked).toEqual([]);
  expect(chat.text()).not.toContain(muted);
  expect(chat.text()).toContain(WHISPER.content);
};

describe("muting a player from their message in the room", () => {
  it("hides their run, uncounted and unheard, and Unmute brings it all back", async () => {
    await start();
    await chat.openMessage("m1");
    await pressExactly(mute);
    expect(server.blocked).toEqual([ALDRIC]);
    expect(chat.lineIds()).toEqual(["m1", "m3"]);
    expect(chat.message("m1").textContent).toContain(muted);
    expect(chat.text()).not.toContain(FIRST.content);
    expect(offers(words.chat.message)).toBe(false);
    await chat.openMessage("m3");
    expect(chat.message("m1").textContent).not.toContain(words.chat.reply);

    await away();
    heard.mockClear();
    await server.says(said("m5", ALDRICS, "hello?", 5));
    expect(useRealtimeChatStore.getState().worldZones[GLOBAL_CHAT_CHANNEL_ID]!.unreadCount).toBe(0);
    expect(heard).not.toHaveBeenCalled();
    await server.says(said("m6", CORWINS, "still there", 6));
    expect(useRealtimeChatStore.getState().worldZones[GLOBAL_CHAT_CHANNEL_ID]!.unreadCount).toBe(1);
    expect(heard).toHaveBeenCalledOnce();

    await act(async () => chat.message("m1").click());
    await pressExactly(unmute);
    expect(server.blocked).toEqual([]);
    expect(chat.text()).toContain(FIRST.content);
    expect(chat.text()).toContain("hello?");
  });

  it("says when Mute did not go through, and changes nothing", async () => {
    await start();
    server.blockWrites = "down";
    await chat.openMessage("m1");
    await pressExactly(mute);
    expect(useEventFeedStore.getState().notices.map(({ kind }) => kind)).toEqual(["error"]);
    expect(mutes()?.blocked).toEqual([]);
    expect(chat.text()).toContain(FIRST.content);
    expect(offers(mute)).toBe(true);
  });
});

it("keeps a player muted who only wrote privately in Messages, after a reload too, and Unmute brings them back", async () => {
  await start();
  await muteDagna();
  await showMessages();
  holdsDagnaMuted();
  await act(async () => useRealtimeChatStore.setState({ blockList: null }));
  expect(chat.text()).toContain(words.chat.loading);
  await act(async () => chatActions().loadBlockedPlayers());
  holdsDagnaMuted();
  await pressExactly(unmute);
  holdsNobodyMuted();
});

describe("chat starting, before it knows who is muted", () => {
  it("holds the room until the list is read, then shows, counts and sounds each message as the list says", async () => {
    server.blocks([ALDRIC]);
    server.blockReads = "held";
    await start();
    await away();
    await server.says(said("m5", ALDRICS, "muted during startup", 5), said("m6", CORWINS, "still there", 6));
    expect(chat.lineIds()).toEqual([]);
    expect(chat.text()).toContain(words.chat.loading);
    expect(chat.tabs()[0]).toBe(global);
    expect(heard).not.toHaveBeenCalled();

    await server.answerOldest("reads");
    expect(chat.text()).not.toContain("muted during startup");
    expect(chat.text()).not.toContain(FIRST.content);
    expect(chat.lineIds()).toContain("m6");
    expect(chat.tabs()[0]).toBe(global);
    expect(chat.dialog()!.querySelector(`[aria-label="1 ${words.chat.unread}"]`)!.textContent).toBe("1");
    expect(heard).toHaveBeenCalledOnce();
  });

  it("takes nothing from a replaced connection's late answer", async () => {
    server.blockReads = "held";
    await start();
    server.blocks([ALDRIC]);
    server.blockReads = "now";
    await startChat(server);
    await server.answerOldest("reads");
    expect(mutes()?.blocked).toEqual([ALDRIC]);
    expect(chat.text()).not.toContain(FIRST.content);
    expect(chat.text()).toContain(THIRD.content);
  });

  it("keeps a Mute, and an Unmute, made while an older read was out", async () => {
    await start();
    for (const [act_, holds] of [
      [muteDagna, holdsDagnaMuted],
      [() => pressExactly(unmute), holdsNobodyMuted],
    ] as const) {
      server.blockReads = "held";
      const reading = chatActions().loadBlockedPlayers();
      await act_();
      await showMessages();
      holds();
      await server.answerOldest("reads");
      await reading;
      await act(async () => {});
      holds();
    }
  });

  it("keeps a Mute, and an Unmute, that commits after a later read was answered", async () => {
    await start();
    for (const [act_, before, holds] of [
      [muteDagna, [], holdsDagnaMuted],
      [() => pressExactly(unmute), [DAGNA], holdsNobodyMuted],
    ] as const) {
      server.blockWrites = "held";
      await act_();
      await act(async () => chatActions().loadBlockedPlayers());
      expect(mutes()).toEqual({ blocked: before, version: server.version });
      await server.answerOldest("writes");
      await showMessages();
      holds();
    }
  });

  it("keeps a conversation hidden when an Unmute's late history page lands after a newer Mute", async () => {
    server.blocks([DAGNA]);
    await start();
    server.histories = "held";
    await showMessages();
    await pressExactly(unmute);
    await openDagna();
    expect(server.held.histories.length).toBeGreaterThan(0);
    await act(async () => chatActions().blockPlayer(DAGNA));
    while (server.held.histories.length > 0) await server.answerOldest("histories");
    await showMessages();
    holdsDagnaMuted();
    server.histories = "now";
    await pressExactly(unmute);
    holdsNobodyMuted();
  });

  it("says once when the list could not be read, keeps the room waiting, and reads it again later", async () => {
    server.blocks([ALDRIC]);
    server.blockReads = "down";
    await start();
    await server.says(said("m6", CORWINS, "still there", 6));
    expect(chat.lineIds()).toEqual([]);
    expect(mutes()).toBeNull();
    server.blockReads = "now";
    await settled(() => expect(mutes()?.blocked).toEqual([ALDRIC]));
    await act(async () => {});
    expect(chat.text()).toContain("still there");
    expect(chat.text()).not.toContain(FIRST.content);
    expect(useEventFeedStore.getState().notices.map(({ kind }) => kind)).toEqual(["error"]);
  });
});

it("shows in the room what a player writes once they are unmuted", async () => {
  server.blocks([DAGNA]);
  await start();
  await showMessages();
  await pressExactly(unmute);
  await showGlobal();
  await server.says(said("m7", [DAGNA, "Dagna"], "back again", 7));
  expect(chat.lineIds()).toEqual(["m1", "m2", "m3", "m7"]);
});
