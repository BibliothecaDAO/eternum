// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: { id: "u7", realmsId: "0x7", name: "You" } }));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session }),
}));
vi.mock("../account-runtime", () => ({ default: () => null }));
// This device takes alerts, under this push id.
const DEVICE = "11111111-1111-4111-8111-111111111111";
vi.mock("@/pwa/use-push-device-id", () => ({ usePushDeviceId: () => DEVICE }));

const { AppShell } = await import("../app-shell");
const { AppChatPage } = await import("./app-chat");
const { useRealtimeChatStore } = await import("@/ui/features/social/realtime-chat/model/store");
const { layOutChatLists } = await import("@/hooks/use-stick-to-latest.test-support");

/** A socket the test drives, as a browser's: it opens, receives, and keeps what the client sent. */
class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static made: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  closed = false;
  readonly sent: Record<string, unknown>[] = [];
  readonly #listeners = new Map<string, ((event: unknown) => void)[]>();
  constructor(readonly url: string) {
    FakeSocket.made.push(this);
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.set(type, [...(this.#listeners.get(type) ?? []), listener]);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.closed = true;
    this.readyState = FakeSocket.CLOSED;
  }
  open() {
    this.readyState = FakeSocket.OPEN;
    this.#listeners.get("open")?.forEach((listener) => listener({}));
  }
  receive(message: unknown) {
    this.#listeners.get("message")?.forEach((listener) => listener({ data: JSON.stringify(message) }));
  }
}

let host: HTMLDivElement;
let root: Root;
let undoLayout: () => void;

beforeEach(() => {
  FakeSocket.made = [];
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input), "https://app.test");
      const body =
        url.pathname === "/api/chat/world"
          ? { messages: [], nextCursor: null }
          : { blocked: [], version: 0, profiles: {} };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
  undoLayout = layOutChatLists();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  undoLayout();
  useRealtimeChatStore.getState().actions.resetClient();
  vi.unstubAllGlobals();
});

it("tells the room it shows on this device, visibly: none hidden, or on Messages", async () => {
  let visibility: DocumentVisibilityState = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  const setVisibility = (next: DocumentVisibilityState) =>
    act(() => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    });
  const told = (socket: FakeSocket) => socket.sent.filter(({ type }) => type === "room:seen").at(-1)?.device;
  const tab = (name: string) =>
    act(() =>
      [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
        .find((each) => each.textContent?.startsWith(name))!
        .click(),
    );

  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<AppChatPage />} />
            </Route>
          </Routes>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  const inbox = FakeSocket.made.find(({ url }) => url.endsWith("/api/chat/inbox"))!;
  await act(async () => {
    inbox.open();
    inbox.receive({
      type: "connected",
      playerId: "0x7",
      displayName: "You",
      channels: ["world:global"],
      threads: [],
    });
  });
  const global = await vi.waitFor(() => {
    const socket = FakeSocket.made.find(({ url }) => url.includes(encodeURIComponent("world:global")));
    expect(socket).toBeDefined();
    return socket!;
  });
  await act(async () => {
    global.open();
    global.receive({ type: "joined:zone", zoneId: "world:global", canWrite: true });
  });
  expect(told(global)).toBe(DEVICE);

  setVisibility("hidden");
  expect(told(global)).toBeNull();
  setVisibility("visible");
  expect(told(global)).toBe(DEVICE);

  tab("Messages");
  expect(told(global)).toBeNull();
  Reflect.deleteProperty(document, "visibilityState");
});
