import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it, vi } from "vitest";

import { LEAVING_KEY, readPageOpenedAfter } from "@/utils/page-navigation";

const OFFLINE_PAGE = readFileSync(resolve(process.cwd(), "public/offline.html"), "utf8");
const PAGE_SCRIPT = OFFLINE_PAGE.match(/<script>([\s\S]*?)<\/script>/)![1];

const openOfflinePage = (reachable: boolean) => {
  const listeners = new Map<string, () => unknown>();
  const reload = vi.fn();
  const browser = {
    fetch: vi.fn(() =>
      reachable
        ? Promise.resolve(new Response(null, { status: 200 }))
        : Promise.reject(new TypeError("Failed to fetch")),
    ),
    location: { href: "https://play.example/g/0x1/1/map", reload },
    document: {
      visibilityState: "visible",
      addEventListener: (type: string, listener: () => unknown) => listeners.set(`document:${type}`, listener),
    },
    addEventListener: (type: string, listener: () => unknown) => listeners.set(type, listener),
    setInterval: vi.fn(),
    sessionStorage: window.sessionStorage,
  };
  new Function(...Object.keys(browser), PAGE_SCRIPT)(...Object.values(browser));
  return { reload, comesOnline: () => listeners.get("online")!(), browser };
};

it("opens the game again by itself once its page answers, never while it does not", async () => {
  const unreachable = openOfflinePage(false);
  await unreachable.comesOnline();
  expect(unreachable.reload).not.toHaveBeenCalled();

  const reachable = openOfflinePage(true);
  await reachable.comesOnline();
  expect(reachable.browser.fetch).toHaveBeenCalledWith("https://play.example/g/0x1/1/map", {
    method: "HEAD",
    cache: "no-store",
  });
  expect(reachable.reload).toHaveBeenCalledOnce();
  expect(window.sessionStorage.getItem(LEAVING_KEY)).toBe("connection-back");
  expect(readPageOpenedAfter(window)).toBe("connection-back");
  expect(reachable.browser.setInterval).toHaveBeenCalledWith(expect.any(Function), 5000);
});
