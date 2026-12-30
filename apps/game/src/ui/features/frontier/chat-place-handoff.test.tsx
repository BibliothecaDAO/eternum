// @vitest-environment jsdom
import { SeasonOver } from "@/launcher/season/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buttonSaying, press } from "@/testing/launcher-page";
import { openMatchPage, sizeMatchPage } from "@/testing/match-page";
import { words as wordTable } from "@/ui/design-system/kit/words";

// The real Frontier HUD on the lab's game, with the real chat in it: only the network and the identity stand in. The
// chat's socket keeps what it is handed to send.
const wire = vi.hoisted(() => ({ sent: [] as unknown[] }));
// Chat reads each player's account through our guardian (app-chat.test.tsx proves that path); here none is known.
vi.mock("@/shell/herald", async (original) => {
  const none = () => null;
  return { ...(await original<typeof import("@/shell/herald")>()), useRealmsAccountOf: () => none };
});
vi.mock("@bibliothecadao/types", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/types")>()),
  RealtimeClient: class {
    close() {}
    setSeenRoom() {}
    setRooms() {}
    askRoomsAgain() {}
    reconnectNow() {}
    send(frame: unknown) {
      wire.sent.push(frame);
    }
  },
}));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({
    status: "signed-in",
    session: { user: { id: "u1", realmsId: "", name: "uxplay", email: "uxplay@example.com", address: "0x7" } },
  }),
}));
vi.mock("@/shell/sign-in/connect", () => ({ useRequestSignIn: () => vi.fn() }));

const { GLOBAL_CHAT_CHANNEL_ID } = await import("@bibliothecadao/types");
const { getEntityName, readExpeditionRules } = await import("@bibliothecadao/eternum");
const { useRealtimeChatStore } = await import("@/ui/features/social/realtime-chat/model/store");
const { LabGame } = await import("@/testing/frontier/lab-game");
const { ChatConnection } = await import("@/shell/chat/app-chat");
const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { FrontierHud } = await import("./frontier-hud");

/** The frame's width, as the layout reads it: a desktop from 1024 px, told to the layout when it changes. */
const viewport = (() => {
  let width = 1440;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return Number(/min-width:\s*(\d+)px/.exec(query)?.[1] ?? Infinity) <= width;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
  }));
  return {
    set: (next: number) => {
      width = next;
      listeners.forEach((listener) => listener());
    },
  };
})();

const REALM = 7;
let host: HTMLDivElement;
let root: Root;
let matchPage: ReturnType<typeof openMatchPage>;
let realmName = "";

beforeEach(() => {
  wire.sent.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify({ blocked: [], version: 0, messages: [], nextCursor: null }), { status: 200 }),
    ),
  );
  matchPage = openMatchPage(390);
  host = matchPage.page;
  root = createRoot(matchPage.web);
});

afterEach(() => {
  act(() => root.unmount());
  matchPage.close();
  act(() => useUIStore.getState().selectOnMap(null));
});

/** The real Frontier HUD over the lab's game. */
const renderHud = async (width: number) => {
  viewport.set(width);
  sizeMatchPage(width);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ChatConnection />
          <LabGame mode="frontier" facts={() => []}>
            {(store) => {
              realmName = getEntityName(REALM, store)!;
              return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
            }}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
};

/** The chat's handshake as it lands: connected, Global joined. */
const connect = () =>
  act(async () =>
    useRealtimeChatStore.setState({
      connectionStatus: "connected",
      identity: { playerId: "0x7", displayName: "uxplay" },
      joinedZoneIds: [GLOBAL_CHAT_CHANNEL_ID],
    }),
  );

const pane = () => document.querySelector("[data-chat-pane]")!;
const share = () => buttonSaying(pane(), wordTable.chat.sharePlace);
const sendWithPlace = async (words: string) => {
  await act(async () => share()!.click());
  expect(buttonSaying(pane(), wordTable.chat.removePlace)?.disabled).toBe(false);
  const field = document.querySelector<HTMLInputElement>(
    `input[aria-label="${wordTable.chat.message} ${wordTable.chat.globalRoom}"]`,
  )!;
  await act(async () => {
    field.value = words;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await press(pane(), wordTable.chat.send);
  expect(wire.sent.at(-1)).toMatchObject({
    type: "world:publish",
    zoneId: GLOBAL_CHAT_CHANNEL_ID,
    payload: {
      content: words,
      metadata: {
        place: expect.objectContaining({
          kind: "structure",
          entityId: REALM,
          game: { chainId: "0x1ab", gameId: 1, name: "Lab" },
          name: realmName,
        }),
      },
    },
  });
};

const openPhoneChat = async () => {
  const chat = host.querySelector<HTMLButtonElement>('[aria-label="Places"] button[aria-label="Chat"]')!;
  await act(async () => chat.click());
};

it("shares the realm a phone player selected before opening Chat from its tab, its card put away", async () => {
  const route = window.location.pathname + window.location.search;
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    await renderHud(390);
    await act(async () => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    await openPhoneChat();
    await connect();
    expect(useUIStore.getState().mapSelection).toBeNull();
    expect(share()?.disabled).toBe(false);
    await sendWithPlace("hold here");
  } finally {
    window.history.replaceState(null, "", route);
  }
});

it("drops what Chat kept once the player picks again: a bare tile is nothing to share", async () => {
  const route = window.location.pathname + window.location.search;
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    await renderHud(390);
    await act(async () => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    await openPhoneChat();
    await act(async () => useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 1, row: 1 } }));
    await openPhoneChat();
    await connect();
    expect(share()?.disabled).toBe(true);
  } finally {
    window.history.replaceState(null, "", route);
  }
});

it("shares the realm a desktop player selected, chat opened from its bar beside the realm's card", async () => {
  await renderHud(1440);
  await act(async () => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
  const chat = host.querySelector<HTMLButtonElement>("[data-chat-strip]")!;
  await act(async () => chat.click());
  await connect();
  expect(useUIStore.getState().mapSelection).toMatchObject({ kind: "structure", entityId: REALM });
  expect(share()?.disabled).toBe(false);
  await sendWithPlace("meet here");
});
