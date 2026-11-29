import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";
import { expect, it, vi } from "vitest";

const OFFLINE_PAGE = readFileSync(new URL("../../public/offline.html", import.meta.url), "utf8");

const openOfflinePage = (answers: () => Promise<Response>) => {
  const reloads: string[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => {
    if (error.message.includes("navigation")) reloads.push(error.message);
  });
  const page = new JSDOM(OFFLINE_PAGE, {
    url: "https://play.example/g/0x1/1/map",
    runScripts: "dangerously",
    virtualConsole,
    beforeParse: (window) => {
      window.fetch = vi.fn(answers) as unknown as typeof window.fetch;
    },
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return { page, reloads, settle };
};

it("opens the game again by itself once its page answers, never while it does not", async () => {
  const unreachable = openOfflinePage(() => Promise.reject(new TypeError("Failed to fetch")));
  unreachable.page.window.dispatchEvent(new unreachable.page.window.Event("online"));
  await unreachable.settle();
  expect(unreachable.reloads).toEqual([]);
  unreachable.page.window.close();

  const reachable = openOfflinePage(() => Promise.resolve(new Response(null, { status: 200 })));
  reachable.page.window.dispatchEvent(new reachable.page.window.Event("online"));
  await reachable.settle();
  await reachable.settle();
  expect(reachable.reloads.length).toBeGreaterThan(0);
  reachable.page.window.close();
});
