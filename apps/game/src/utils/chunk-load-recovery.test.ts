import { afterEach, describe, expect, it, vi } from "vitest";

import { recoverChunkLoad } from "./chunk-load-recovery";
import { pageNavigation } from "./page-navigation";

function createBrowser() {
  const values = new Map<string, string>();
  return {
    navigator: { onLine: true },
    sessionStorage: {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => values.set(key, value)),
    },
  };
}

const reloads = () => vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});

describe("deployment chunk recovery", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does not interrupt a pending transaction or consume its recovery attempt", () => {
    const reload = reloads();
    const browser = createBrowser();
    recoverChunkLoad(new Event("vite:preloadError"), browser as unknown as Window, true, "release");
    expect(reload).not.toHaveBeenCalled();
    expect(browser.sessionStorage.setItem).not.toHaveBeenCalled();
    recoverChunkLoad(new Event("vite:preloadError"), browser as unknown as Window, false, "release");
    expect(reload.mock.calls).toEqual([["new-version"]]);
  });

  it("reloads once per version, saying why, and leaves repeated failures to the crash UI", () => {
    const reload = reloads();
    const browser = createBrowser();
    const first = new Event("vite:preloadError", { cancelable: true });
    recoverChunkLoad(first, browser as unknown as Window, false, "release-a");
    const repeat = new Event("vite:preloadError", { cancelable: true });
    recoverChunkLoad(repeat, browser as unknown as Window, false, "release-a");
    expect(reload.mock.calls).toEqual([["new-version"]]);
    expect(first.defaultPrevented).toBe(true);
    expect(repeat.defaultPrevented).toBe(false);
    recoverChunkLoad(new Event("vite:preloadError"), browser as unknown as Window, false, "release-b");
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("does not reload offline or when storage is unavailable, as it does online with storage", () => {
    const reload = reloads();
    const browser = createBrowser();
    browser.navigator.onLine = false;
    recoverChunkLoad(new Event("vite:preloadError"), browser as unknown as Window, false, "release");
    expect(browser.sessionStorage.setItem).not.toHaveBeenCalled();
    browser.navigator.onLine = true;
    browser.sessionStorage.setItem.mockImplementation(() => {
      throw new Error("Storage denied");
    });
    recoverChunkLoad(new Event("vite:preloadError"), browser as unknown as Window, false, "release");
    expect(reload).not.toHaveBeenCalled();
    recoverChunkLoad(new Event("vite:preloadError"), createBrowser() as unknown as Window, false, "release");
    expect(reload.mock.calls).toEqual([["new-version"]]);
  });
});
