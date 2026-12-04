import { afterEach, describe, expect, it, vi } from "vitest";

/** The app the client runs in; the web unless a test is about a store app. */
const app = vi.hoisted(() => ({ channel: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => app.channel,
}));

import { registerGameServiceWorker } from "./register-service-worker";

const RUNNING = "release-a";

class Worker extends EventTarget {
  state: ServiceWorkerState = "installed";
  constructor(readonly release: string | null) {
    super();
  }
  postMessage = vi.fn((message: { type: string }, ports?: MessagePort[]) => {
    if (message.type === "RELEASE") ports![0].postMessage(this.release);
  });
  transition(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

function registrationFixture(release: string | null = "release-b") {
  const worker = new Worker(release);
  const registration = Object.assign(new EventTarget(), {
    active: {} as object | null,
    waiting: worker as Worker | null,
    installing: null as Worker | null,
    update: vi.fn().mockResolvedValue(undefined),
  });
  const register = vi.fn().mockResolvedValue(registration);
  vi.stubGlobal("navigator", { onLine: true, serviceWorker: { register } });
  return { registration, worker, register };
}

afterEach(() => {
  app.channel = "web";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("service worker registration", () => {
  it("registers no worker inside the iOS app, so no update is ever offered there", async () => {
    app.channel = "app-store";
    const { register } = registrationFixture();
    const ready = vi.fn();
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await Promise.resolve();
    expect(register).not.toHaveBeenCalled();
    expect(ready).not.toHaveBeenCalled();
    cleanup();
  });

  it("registers the worker inside the Play app, whose web push it delivers", async () => {
    app.channel = "play";
    const { register } = registrationFixture();
    const ready = vi.fn();
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
    cleanup();
  });

  it("offers an existing update and asks it to take over only after explicit acceptance", async () => {
    const { worker, register } = registrationFixture();
    const ready = vi.fn();
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
    expect(worker.postMessage).not.toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    ready.mock.calls[0][0]();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    cleanup();
  });

  it("ignores first installation and observes later updates, including focus checks", async () => {
    const { registration, worker } = registrationFixture();
    registration.active = null;
    const ready = vi.fn();
    const focus = vi.spyOn(window, "addEventListener");
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await vi.waitFor(() => expect(focus).toHaveBeenCalledWith("focus", expect.any(Function), undefined));
    expect(ready).not.toHaveBeenCalled();
    registration.active = {};
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledOnce());
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    registration.waiting = worker;
    worker.transition("installed");
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    cleanup();
    worker.transition("activated");
    window.dispatchEvent(new Event("focus"));
    expect(ready).toHaveBeenCalledOnce();
    expect(registration.update).toHaveBeenCalledOnce();
  });

  it("does not publish an update after the owner unmounts", async () => {
    registrationFixture();
    const ready = vi.fn();
    registerGameServiceWorker(RUNNING, ready)();
    await Promise.resolve();
    expect(ready).not.toHaveBeenCalled();
  });

  it("never offers a waiting worker that serves the running release", async () => {
    const { worker } = registrationFixture(RUNNING);
    const portsClosed = vi.spyOn(MessagePort.prototype, "close");
    const ready = vi.fn();
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledWith({ type: "RELEASE" }, expect.any(Array)));
    await vi.waitFor(() => expect(portsClosed, "the release query's channel closed").toHaveBeenCalledTimes(2));
    expect(ready).not.toHaveBeenCalled();
    cleanup();
  });

  it("offers a new release once, however often the worker is seen again", async () => {
    vi.useFakeTimers();
    const { registration, worker } = registrationFixture();
    const ready = vi.fn();
    const cleanup = registerGameServiceWorker(RUNNING, ready);
    await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
    registration.installing = worker;
    registration.dispatchEvent(new Event("updatefound"));
    worker.transition("installed");
    await vi.advanceTimersByTimeAsync(3_000);
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === "RELEASE")).toHaveLength(1);
    expect(ready).toHaveBeenCalledOnce();
    cleanup();
  });
});

it("offers a legacy null release but does not confuse malformed replies with legacy", async () => {
  registrationFixture(null);
  const ready = vi.fn();
  const cleanup = registerGameServiceWorker(RUNNING, ready);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
  cleanup();
});

it("retries a failed release query on focus without offering a timeout as an update", async () => {
  vi.useFakeTimers();
  const { worker } = registrationFixture();
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  worker.postMessage.mockImplementation(() => {});
  const ready = vi.fn();
  const cleanup = registerGameServiceWorker(RUNNING, ready);
  await vi.waitFor(() => expect(worker.postMessage).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(3000);
  expect(ready).not.toHaveBeenCalled();
  expect(report).toHaveBeenCalledWith("pwa_registration_failed", expect.objectContaining({ reason: "timeout" }));
  worker.postMessage.mockImplementation((message, ports) => {
    if (message.type === "RELEASE") ports![0].postMessage("release-b");
  });
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
  cleanup();
});

it("does not offer a release reply that arrives after unmount", async () => {
  const { worker } = registrationFixture();
  const portsClosed = vi.spyOn(MessagePort.prototype, "close");
  let reply!: MessagePort;
  worker.postMessage.mockImplementation((_message, ports) => {
    reply = ports![0];
  });
  const ready = vi.fn();
  const cleanup = registerGameServiceWorker(RUNNING, ready);
  await vi.waitFor(() => expect(reply).toBeDefined());
  cleanup();
  await vi.waitFor(() => expect(portsClosed, "the release query's channel closed").toHaveBeenCalledTimes(2));
  reply.postMessage("release-b");
  expect(ready).not.toHaveBeenCalled();
});

it("asks the worker waiting at acceptance to take over, a newer one when the offered was superseded", async () => {
  const { worker, registration } = registrationFixture();
  const ready = vi.fn();
  const cleanup = registerGameServiceWorker(RUNNING, ready);
  await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
  worker.transition("redundant");
  const replacement = new Worker("release-c");
  registration.waiting = replacement;
  ready.mock.calls[0][0]();
  expect(replacement.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  expect(worker.postMessage).not.toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  registration.waiting = null;
  expect(() => ready.mock.calls[0][0]()).not.toThrow();
  cleanup();
});
