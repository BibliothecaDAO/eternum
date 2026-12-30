import type { AccountHistory, Session } from "@realms-world/identity";
import { QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import App, { appRoutes } from "@/app";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { AccountWindows } from "@/launcher/windows/account-windows";
import { INBOX_PATH } from "@/launcher/windows/place-dock";
import { appQueryClient } from "@/runtime/query-client";
import { ALDRIC, CORWIN, listed, ME, openChatServer, said, whispered } from "@/testing/chat-server";
import { chatActions } from "@/testing/chat-window-page";
import { leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

import { ChatConnection } from "./chat/app-chat";
import { SHELL_ROUTE_PATHS } from "./shell-routes";

const FIRST = { realmsId: ME, name: "Aldric", friend: "Aldwina" };
const SECOND = { realmsId: "0xb2", name: "Berenike", friend: "Bertrand" };
const TRACE_OF_FIRST = /Ald(ric|wina)/;
type Player = typeof FIRST;

const sessionOf = ({ realmsId, name }: Player): Session => ({
  session: { id: realmsId, expiresAt: "2099-01-01T00:00:00.000Z", userId: realmsId },
  user: { id: realmsId, realmsId, name, email: `${name}@mail.test`, address: null },
});

const historyOf = ({ friend }: Player): AccountHistory => ({
  purchases: [],
  credits: [],
  gifts: [
    {
      credit: `credit-${friend}`,
      chainId: "0x1",
      gameId: 7,
      past: false,
      reason: { kind: "friend", friend },
      fragments: { amount: 100, sentAt: Math.floor(Date.now() / 1000) - 3600 },
    },
  ],
  redeemed: [],
});

const server = { player: FIRST as Player | null, isSlow: false, late: [] as (() => void)[] };
const answered = <Answer,>(answerFor: (player: Player) => Answer): Promise<Answer> => {
  const { player } = server;
  if (player === null) return Promise.reject(new Error("signed out"));
  if (!server.isSlow) return Promise.resolve(answerFor(player));
  return new Promise((resolve) => server.late.push(() => resolve(answerFor(player))));
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(server, { player: FIRST, isSlow: false, late: [] });
  vi.stubGlobal("fetch", async () => Response.json({ games: [], phases: [], next: null, failures: [], profiles: {} }));
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => server.player && sessionOf(server.player));
  vi.spyOn(identityClient, "accountHistory").mockImplementation(() => answered(historyOf));
  vi.spyOn(identityClient, "invitedFriends").mockImplementation(() =>
    answered(({ friend }) => ({
      friends: [{ id: 1, realmsId: "0xc3", name: friend, joinedAt: 1_700_000_000, glory: null, state: "joined" }],
      leader: null,
    })),
  );
  vi.spyOn(identityClient, "joinedShare").mockImplementation(() =>
    answered(({ friend }) => ({ kind: "aspect", chainId: null, gameId: null, moment: 1, name: friend })),
  );
  vi.spyOn(identityClient, "addOpeningProgress").mockResolvedValue({ reached: [], seen: [] });
});

afterEach(async () => {
  await leaveLauncherPages();
  appQueryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const standAt = (at: string) =>
  openLauncherPage(
    {
      "/*": (
        <QueryClientProvider client={appQueryClient}>
          <ChatConnection />
          <Routes>{appRoutes()}</Routes>
          <AccountWindows />
        </QueryClientProvider>
      ),
    },
    { at, land: false },
  );

const signIn = (player: Player | null) =>
  act(async () => {
    server.player = player;
    useIdentitySessionStore.getState().applySession(player && sessionOf(player));
  });

const shown = () => document.body.innerHTML;

const watchForTraces = () => {
  const traces: string[] = [];
  const look = () => void traces.push(...(shown().match(TRACE_OF_FIRST) ?? []));
  look();
  const watch = new MutationObserver(look);
  watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  return () => {
    watch.disconnect();
    look();
    return traces;
  };
};

const PLACES = {
  Home: "/",
  Skins: SHELL_ROUTE_PATHS.cosmetics,
  Shop: SHELL_ROUTE_PATHS.shop,
  "the Great Hall": SHELL_ROUTE_PATHS.profile,
  "the friends in the Great Hall": SHELL_ROUTE_PATHS.referrals,
  "the inbox": `/${INBOX_PATH}`,
};

it.each(Object.entries(PLACES))(
  "leaves nothing of a player who signed out to the next one, at any moment, on %s",
  async (_, at) => {
    await signIn(FIRST);
    await standAt(at);
    await settled(() => expect(shown()).toMatch(TRACE_OF_FIRST));
    server.isSlow = true;
    await act(async () => void appQueryClient.invalidateQueries());
    server.isSlow = false;

    await signIn(null);
    const tracesSeen = watchForTraces();
    await signIn(SECOND);
    await settled(() => expect(shown()).toContain(SECOND.name));
    expect(server.late.length).toBeGreaterThan(0);
    await act(async () => server.late.forEach((answer) => answer()));
    await settled(() => expect(shown()).toContain(SECOND.name));
    expect(tracesSeen()).toEqual([]);
  },
);

const openChatBesidePages = () => {
  const answerPages = fetch;
  const chat = openChatServer();
  const answerChat = fetch;
  vi.stubGlobal("fetch", (input: string | URL | Request, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).includes("/api/chat/")
      ? answerChat(input, init)
      : answerPages(input, init),
  );
  return chat;
};

it.each(["signs out first", "replaces it at once"])(
  "leaves no line of a player's rooms to the next account, which %s",
  async (way) => {
    const chat = openChatBesidePages();
    const line = said("m1", [CORWIN, "Corwin"], `${FIRST.friend} holds the river`, 1);
    chat.room = () => ({ messages: [line], nextCursor: null });
    await signIn(FIRST);
    await standAt("/");
    await settled(() => expect(chat.inbox()).toBeDefined());
    await chat.connect();
    await settled(() => expect(shown()).toContain(line.content));
    const before = chat.roomSocket();

    if (way === "signs out first") await signIn(null);
    await signIn(SECOND);
    await settled(() => expect(shown()).toContain(SECOND.name));
    const history = chat.room(null);
    await before.receive({ type: "joined:zone", zoneId: line.zoneId, canWrite: true, history });
    expect(shown()).not.toContain(line.content);
    expect(Object.values(useRealtimeChatStore.getState().worldZones).flatMap(({ messages }) => messages)).toEqual([]);
    chat.close();
  },
);

it("leaves nothing of a player's private messages to the next one, not even an answer still on its way", async () => {
  const chat = openChatBesidePages();
  const line = whispered("d1", ALDRIC, `${FIRST.friend} waits at the gate`, 1);
  chat.conversation = () => ({ messages: [line], nextCursor: null });
  await signIn(FIRST);
  await standAt("/");
  await settled(() => expect(chat.inbox()).toBeDefined());
  await chat.connect(listed(1, line));
  await act(async () => document.querySelector<HTMLElement>("[data-chat-strip]")!.click());
  await press(document.body, words.chat.messages);
  await settled(() => expect(shown()).toContain(line.content));
  chat.histories = "held";
  await act(async () => chatActions().openConversation(ALDRIC));
  await settled(() => expect(chat.held.histories).not.toHaveLength(0));

  await signIn(null);
  const tracesSeen = watchForTraces();
  await signIn(SECOND);
  await settled(() => expect(shown()).toContain(SECOND.name));
  await chat.answerOldest("histories");
  await settled(() => expect(shown()).toContain(SECOND.name));
  expect(tracesSeen()).toEqual([]);
  chat.close();
});

it("shows nothing of one player once another account has replaced theirs without a sign-out", async () => {
  await signIn(FIRST);
  const { page } = await standAt("/");
  await settled(() => expect(page.textContent).toContain(FIRST.name));
  await signIn(SECOND);
  await settled(() => expect(page.textContent).toContain(SECOND.name));
  expect(document.body.innerHTML).not.toMatch(TRACE_OF_FIRST);
});

it("tells a player who signs out on the launcher while offline that this device's alerts are still on, until Retry", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const getRegistration = vi.fn(async (): Promise<undefined> => undefined);
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: Object.assign(new EventTarget(), { getRegistration, getRegistrations: async () => [] }),
  });
  await signIn(FIRST);
  const { page } = await openLauncherPage({}, { at: "/", land: false });
  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<App />));
  try {
    await settled(() => expect(page.textContent).toContain(FIRST.name));
    expect(shown()).not.toContain(words.notificationAttention);

    getRegistration.mockRejectedValue(new Error("offline"));
    await signIn(null);
    await settled(() =>
      expect(page.querySelector('[role="alert"]')?.textContent).toContain(words.notificationAttention),
    );

    getRegistration.mockResolvedValue(undefined);
    await press(page, words.retry);
    await settled(() => expect(shown()).not.toContain(words.notificationAttention));
  } finally {
    await act(async () => root.unmount());
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});
