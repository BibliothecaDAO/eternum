import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setViewport, VIEWPORT } from "./browser-session.mjs";
import { shortPageStep } from "./steps/short-page.mjs";

const PHONE = { width: 360, height: 740 };
const SHORT = { width: 360, height: 590 };
const PLACE_BEHIND = {
  "/": "home",
  "/islands": "islands",
  "/season": "season",
  "/shop": "shop",
  "/cosmetics": "skins",
  "/profile": "hall",
};
const SHOWN = { controls: 14, covered: [], clear: 150 };

const launcher = ({ dead = [], shown = {}, breaksAt = null } = {}) => {
  const page = { size: { ...PHONE }, path: "/", inWindow: false };
  const click = (link) => {
    const href = /href="([^"]+)"/.exec(link)?.[1] ?? "close";
    if (dead.includes(href)) return;
    if (href === "close") page.inWindow = false;
    else if (href === "/chat") page.inWindow = true;
    else page.path = href;
  };
  return {
    page,
    run([command, ...said]) {
      if (command === "click") click(said[0]);
      else page.size = { width: Number(said[1]), height: Number(said[2]) };
    },
    read(script) {
      if (script.includes("location.pathname")) return page.path;
      if (script.endsWith("!== null)")) return true;
      const place = PLACE_BEHIND[page.path];
      if (place === breaksAt) throw new Error("the page broke");
      const { width, height } = page.size;
      return { size: [width, height], place, inWindow: page.inWindow, ...SHOWN, ...shown[place] };
    },
  };
};

const play = async (browser) => {
  const played = shortPageStep.play({ browser, extraScreenshot: () => {} });
  const verdict = played.then(
    (seen) => shortPageStep.verify({ played: seen }),
    (error) => ({ status: "threw", reason: error.message }),
  );
  await vi.runAllTimersAsync();
  return verdict;
};

const own = { ...VIEWPORT };
beforeEach(() => {
  vi.useFakeTimers();
  setViewport(PHONE);
});
afterEach(() => {
  vi.useRealTimers();
  setViewport(own);
});

it("reads all seven places at the short size, then gives the page its own size back", async () => {
  const browser = launcher();
  const { status, visits } = await play(browser);
  expect(status).toBe("completed");
  expect(visits.map(({ name }) => name)).toEqual(["home", "islands", "season", "shop", "skins", "hall", "chat"]);
  expect(new Set(visits.map(({ size }) => size.join("x")))).toEqual(new Set([`${SHORT.width}x${SHORT.height}`]));
  expect(browser.page).toMatchObject({ size: PHONE, inWindow: false });
});

it.each([
  ["a door that leads nowhere", { dead: ["/cosmetics"] }, "skins"],
  ["a Chat that never opens", { dead: ["/chat"] }, "chat"],
  ["a Chat that does not close", { dead: ["close"] }, "chat"],
  ["a place with no control", { shown: { shop: { controls: 0 } } }, "shop"],
  ["a covered control", { shown: { hall: { covered: ["Shop"] } } }, "hall"],
  ["a land hidden behind its panel", { shown: { season: { clear: 12 } } }, "season"],
])("refuses %s, and names its place", async (_, faults, name) => {
  const { status, reason } = await play(launcher(faults));
  expect(status).toBe("failed");
  expect(reason).toMatch(new RegExp(`^${name}: `));
});

it("gives the page its own size back when a visit breaks", async () => {
  const browser = launcher({ breaksAt: "shop" });
  expect(await play(browser)).toEqual({ status: "threw", reason: "the page broke" });
  expect(browser.page.size).toEqual(PHONE);
});
