import { afterEach, describe, expect, it, vi } from "vitest";

import { dropPagesKeptBehind, keepLeavingCause, readPageOpenedAfter } from "./page-navigation";

const pageAfter = ({ discarded = false, navigation = "navigate" } = {}) =>
  ({
    sessionStorage: window.sessionStorage,
    document: { wasDiscarded: discarded },
    performance: { getEntriesByType: () => [{ type: navigation }] },
  }) as unknown as Window;

describe("the page's one way to reload", () => {
  afterEach(() => window.sessionStorage.clear());

  it("keeps why it reloaded for the page that opens next, which reads it once", () => {
    keepLeavingCause(window, "new-version");

    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("new-version");
    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("browser-reload");
  });

  it("names a reload nobody in the page asked for: the browser's own, or a tab it discarded", () => {
    expect(readPageOpenedAfter(pageAfter({ discarded: true }))).toBe("browser-discarded");
    expect(readPageOpenedAfter(pageAfter({ navigation: "reload" }))).toBe("browser-reload");
    expect(readPageOpenedAfter(pageAfter())).toBeNull();
  });
});

describe("the pages a browser keeps for Back", () => {
  const browserThatDropsAKeptPageAnotherWaitsFor = () => {
    const holder = new Map<string, string>();
    const dropped: string[] = [];
    const tab = () => {
      const kept = new Map<string, string>();
      const sessionStorage = {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
      };
      return (name: string) => {
        const locks = {
          request: (lock: string, whileHeld: () => Promise<unknown>) => {
            const before = holder.get(lock);
            if (before) dropped.push(before);
            holder.set(lock, name);
            return whileHeld();
          },
        };
        return { navigator: { locks }, crypto: window.crypto, sessionStorage } as unknown as Window;
      };
    };
    return { dropped, tab };
  };

  it("are dropped by the tab's next page, and another tab's page is left alone", () => {
    const { dropped, tab } = browserThatDropsAKeptPageAnotherWaitsFor();
    const open = tab();
    const beside = tab();

    void dropPagesKeptBehind(open("first load"));
    void dropPagesKeptBehind(beside("another tab"));
    expect(dropped).toEqual([]);

    void dropPagesKeptBehind(open("second load"));
    void dropPagesKeptBehind(open("third load"));
    expect(dropped).toEqual(["first load", "second load"]);
  });

  const refusing = (reason: string) => new DOMException(reason, "AbortError");
  const locksTakenAway = { request: () => Promise.reject(refusing("the page is put aside")) };
  const blockedStorage = {
    getItem: () => {
      throw refusing("storage is blocked");
    },
  };

  it.each([
    ["there are no locks", { navigator: {}, sessionStorage }, []],
    [
      "the browser takes the lock away",
      { navigator: { locks: locksTakenAway }, sessionStorage },
      ["the page is put aside"],
    ],
    [
      "storage is blocked",
      { navigator: { locks: locksTakenAway }, sessionStorage: blockedStorage },
      ["storage is blocked"],
    ],
  ])("stop no page from opening where %s", async (_, browser, reasons) => {
    const told = vi.spyOn(console, "info").mockImplementation(() => {});
    await dropPagesKeptBehind({ ...browser, crypto: window.crypto } as unknown as Window);
    expect(told.mock.calls.map(([, error]) => (error as DOMException).message)).toEqual(reasons);
    told.mockRestore();
  });
});
