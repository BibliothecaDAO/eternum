import { afterEach, describe, expect, it, vi } from "vitest";

import { openWebSocket } from "./web-socket";

class BareSocket {
  readyState = 0;
  closed = false;

  constructor(readonly url: string) {}

  close() {
    this.closed = true;
    this.readyState = 3;
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("a socket opened through openWebSocket", () => {
  it("is given up while still connecting at 10 s, even from a stand-in with no events or constants, as the lab's Herald", () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", BareSocket);
    const stuck = openWebSocket("wss://herald.realms.party/games/1") as unknown as BareSocket;
    const opened = openWebSocket("wss://herald.realms.party/games/2") as unknown as BareSocket;
    opened.readyState = 1;

    vi.advanceTimersByTime(9_999);
    expect(stuck.closed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(stuck.closed).toBe(true);
    expect(opened.closed).toBe(false);
  });
});
