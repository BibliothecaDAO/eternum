// @vitest-environment node
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { buildMentionNotification } from "@bibliothecadao/notifications";
import { sharedWords } from "@bibliothecadao/types";
import { beforeEach, afterEach, expect, it, vi } from "vitest";

let installNotificationWorker: typeof import("./notification-worker").installNotificationWorker;
beforeEach(async () => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  vi.resetModules();
  ({ installNotificationWorker } = await import("./notification-worker"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The icon the build stamps into the worker, and the status bar's badge every alert carries. */
const ICON = "/images/game-pwa-192x192.png";
const BADGE = "/images/game-badge-96x96.png";

const now = Date.now();
const payload = {
  version: 1,
  id: "story:1",
  owner: "0x1",
  title: "Battle",
  body: "A battle was confirmed",
  target: "/g/0xa1/1",
  createdAt: now,
  expiresAt: now + 120_000,
};
function harness() {
  const handlers = new Map<string, (event: any) => void>();
  const client = {
    id: "page",
    url: "https://game.test/g/0xa1/1/map",
    focused: false,
    visibilityState: "hidden",
    focus: vi.fn(),
    navigate: vi.fn(),
    postMessage: vi.fn(),
  };
  const registration = {
    showNotification: vi.fn(),
    getNotifications: vi.fn().mockResolvedValue([]),
    pushManager: { getSubscription: vi.fn().mockResolvedValue(null) },
  };
  const clients = {
    get: vi.fn().mockResolvedValue(client),
    matchAll: vi.fn().mockResolvedValue([client]),
    openWindow: vi.fn(),
  };
  installNotificationWorker({
    addEventListener: (name: string, fn: any) => handlers.set(name, fn),
    registration,
    clients,
    location: { origin: "https://game.test" },
    REALMS_ALERT_ICON: ICON,
  } as any);
  const send = async (action = "deliver", override: Record<string, unknown> = {}) => {
    const reply = vi.fn();
    let work: Promise<void> | undefined;
    handlers.get("message")!({
      data: { type: "GAME_NOTIFICATION", owner: "0x1", action, token: "token", payload, ...override },
      source: { id: "page" },
      ports: [{ postMessage: reply }],
      waitUntil: (promise: Promise<void>) => {
        work = promise;
      },
    });
    await work;
    return reply.mock.calls[0]?.[0];
  };
  const click = async (data: unknown) => {
    let work: Promise<void> | undefined;
    const close = vi.fn();
    handlers.get("notificationclick")!({
      notification: { data, close },
      waitUntil: (promise: Promise<void>) => {
        work = promise;
      },
    });
    await work;
    expect(close).toHaveBeenCalledOnce();
  };
  const push = async (value: unknown) => {
    let work: Promise<void> | undefined;
    handlers.get("push")!({
      data: { text: () => JSON.stringify(value) },
      waitUntil: (promise: Promise<void>) => {
        work = promise;
      },
    });
    await work;
  };
  return { client, clients, registration, send, click, push };
}
it("delivers once across worker restarts, respects foreground activity and stops revoked push", async () => {
  const h = harness();
  const enabled = await h.send("enable");
  expect(enabled.ok).toBe(true);
  const token = enabled.value.token;
  const local = { ...payload, createdAt: Date.now() };
  const replies = await Promise.all([
    h.send("deliver", { token, payload: local }),
    h.send("deliver", { token, payload: local }),
  ]);
  expect(replies.map((reply) => reply.value)).toEqual(["shown", "suppressed"]);
  expect(h.registration.showNotification).toHaveBeenCalledOnce();
  expect(h.registration.showNotification).toHaveBeenCalledWith("Battle", {
    body: "A battle was confirmed",
    tag: "story:1",
    data: local,
    icon: ICON,
    badge: BADGE,
  });

  h.client.visibilityState = "visible";
  const visible = { ...local, id: "visible" };
  expect((await h.send("deliver", { token, payload: visible })).value).toBe("foreground");
  h.client.visibilityState = "hidden";
  expect((await h.send("deliver", { token, payload: visible })).value).toBe("suppressed");
  expect(h.registration.showNotification).toHaveBeenCalledOnce();

  const restarted = harness();
  expect((await restarted.send("deliver", { token, payload: local })).value).toBe("suppressed");
  expect((await restarted.send("deliver", { token, payload: { ...local, owner: "0x2" } })).ok).toBe(false);
  expect((await restarted.send("deliver", { token, payload: { ...local, target: "https://other.test" } })).ok).toBe(
    false,
  );
  expect(restarted.registration.showNotification).not.toHaveBeenCalled();

  const prepared = await restarted.send("prepare-push");
  expect(prepared.ok).toBe(true);
  const id = prepared.value.id;
  expect((await restarted.send("activate-push", { id })).ok).toBe(true);
  const notification = {
    ...local,
    createdAt: Date.now(),
    id: "story:v1:0xa1:0x123:0x7:0xabc:logical:BattleStory:0x64",
    tag: "thread:one",
  };
  const envelope = { version: 1, kind: "game", subscriptionId: id, notification };
  await restarted.push(envelope);
  expect(restarted.registration.showNotification).not.toHaveBeenCalled();
  expect((await restarted.send("prepare-automatic", { id })).ok).toBe(true);
  expect((await restarted.send("acknowledge-automatic", { id })).ok).toBe(true);
  restarted.clients.matchAll.mockResolvedValue([]);
  await restarted.push(envelope);
  await restarted.push(envelope);
  expect(restarted.registration.showNotification).toHaveBeenCalledOnce();
  expect(restarted.registration.showNotification).toHaveBeenCalledWith(
    notification.title,
    expect.objectContaining({ tag: "thread:one", icon: ICON, badge: BADGE }),
  );
  await restarted.click(envelope);
  expect(restarted.clients.openWindow).toHaveBeenCalledWith("https://game.test/g/0xa1/1");

  expect((await restarted.send("revoke-push", { id })).ok).toBe(true);
  await restarted.push({
    ...envelope,
    notification: { ...notification, id: "story:v1:0xa1:0x123:0x7:0xabc:logical:BattleStory:0x65" },
  });
  await restarted.click(envelope);
  expect(restarted.registration.showNotification).toHaveBeenCalledOnce();
  expect(restarted.clients.openWindow).toHaveBeenCalledOnce();
  expect((await restarted.send("disable")).ok).toBe(true);
  expect((await restarted.send("deliver", { token, payload: { ...local, id: "disabled" } })).value).toBe("suppressed");
});

it("shows a mention's alert and, pressed, hands its chat to a Realms window that opens it, else opens its page", async () => {
  // A clock that moves on every read: the alert's times come from one reading, as the server builds them.
  let clock = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => (clock += 1));
  const h = harness();
  const prepared = await h.send("prepare-push");
  const id = prepared.value.id;
  expect((await h.send("activate-push", { id })).ok).toBe(true);
  const mention = (place: { kind: "global" } | { kind: "lobby"; slot: string }) => ({
    version: 1,
    kind: "mention",
    subscriptionId: id,
    notification: buildMentionNotification(
      {
        messageId: crypto.randomUUID(),
        recipientOwner: "0x1",
        senderDisplayName: "Lady Ada",
        place,
        createdAt: Date.now(),
      },
      Date.now(),
    ),
  });
  const global = mention({ kind: "global" });
  h.clients.matchAll.mockResolvedValue([]);
  await h.push(global);
  expect(h.registration.showNotification).toHaveBeenCalledWith(
    sharedWords.alerts.pushes.mention("Lady Ada").title,
    expect.objectContaining({ tag: "mention:global" }),
  );

  // No Realms window: the press opens the app's chat page.
  await h.click(global);
  expect(h.clients.openWindow).toHaveBeenCalledWith("https://game.test/chat");

  // A game open: brought forward and told what to open, its chat opening over it.
  h.clients.matchAll.mockResolvedValue([h.client]);
  await h.click(global);
  expect(h.client.focus).toHaveBeenCalledOnce();
  expect(h.client.postMessage).toHaveBeenCalledWith({
    type: "chat-alert-pressed",
    kind: "mention",
    target: "/chat",
    tag: "mention:global",
  });
  expect(h.clients.openWindow).toHaveBeenCalledOnce();

  // A lobby's mention: a game is left as it is and the lobby opens; an app page is told, and goes there itself.
  const lobby = mention({ kind: "lobby", slot: "blitz-1630" });
  await h.click(lobby);
  expect(h.client.focus).toHaveBeenCalledOnce();
  expect(h.clients.openWindow).toHaveBeenLastCalledWith("https://game.test/blitz/slot-blitz-1630");
  const app = { ...h.client, url: "https://game.test/season", focus: vi.fn(), postMessage: vi.fn() };
  h.clients.matchAll.mockResolvedValue([h.client, app]);
  await h.click(lobby);
  expect(app.focus).toHaveBeenCalledOnce();
  expect(app.postMessage).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "mention", target: "/blitz/slot-blitz-1630" }),
  );
});
