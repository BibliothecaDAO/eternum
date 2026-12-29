import { JSDOM } from "jsdom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setViewport, VIEWPORT } from "./browser-session.mjs";
import { shortPageStep } from "./steps/short-page.mjs";
import { wordAt } from "../words-table.mjs";

const PHONE = { width: 360, height: 740 };
const SHORT = { width: 360, height: 590 };
const PLACE_BEHIND = {
  "/": "home",
  "/play": "gate",
  "/season": "season",
  "/shop": "shop",
  "/cosmetics": "skins",
  "/profile": "hall",
};
const LEADS_TO = {
  [wordAt("app.play")]: "/play",
  [wordAt("placeBar.season")]: "/season",
  [wordAt("placeBar.shop")]: "/shop",
  [wordAt("placeBar.skins")]: "/cosmetics",
  [wordAt("placeBar.chat")]: "/chat",
  [wordAt("hall.title")]: "/profile",
  [wordAt("launcherVictory.home")]: "/",
  [wordAt("close")]: "close",
};
const SHOWN = { controls: 14, covered: [], clear: 150 };

const FLIGHT_MS = 1_200;

const launcher = ({ dead = [], shown = {}, breaksAt = null, flightMs = FLIGHT_MS } = {}) => {
  const page = { size: { ...PHONE }, path: "/", inWindow: false, landsAt: 0 };
  const click = (link) => {
    const href = LEADS_TO[/aria-label\$?="(?:, )?([^"]+)"/.exec(link)[1]];
    if (page.path === "/" && Date.now() < page.landsAt) throw new Error("Home is still in flight");
    if (dead.includes(href)) return;
    if (href === "close") page.inWindow = false;
    else if (href === "/chat") page.inWindow = true;
    else Object.assign(page, { path: href, landsAt: Date.now() + flightMs });
  };
  return {
    page,
    run([command, ...said]) {
      if (command === "click") click(said[0]);
      else page.size = { width: Number(said[1]), height: Number(said[2]) };
    },
    read(script) {
      if (script.includes("location.pathname")) return page.path;
      if (script.includes("data-landed")) return page.path === "/" && Date.now() >= page.landsAt;
      if (script.endsWith("!== null)")) return true;
      const place = PLACE_BEHIND[page.path];
      if (place === breaksAt) throw new Error("the page broke");
      const { width, height } = page.size;
      const flies = Date.now() < page.landsAt;
      const seen = flies ? { controls: 7, covered: [], clear: 400 } : { ...SHOWN, ...shown[place] };
      return { size: [width, height], landed: flies ? null : place, inWindow: page.inWindow, ...seen };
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
  expect(visits.map(({ name }) => name)).toEqual(["home", "games", "season", "shop", "skins", "hall", "chat"]);
  expect(new Set(visits.map(({ size }) => size.join("x")))).toEqual(new Set([`${SHORT.width}x${SHORT.height}`]));
  expect(browser.page).toMatchObject({ size: PHONE, inWindow: false });
});

it.each([
  ["a door that leads nowhere", { dead: ["/cosmetics"] }, "skins"],
  ["a Chat that never opens", { dead: ["/chat"] }, "chat"],
  ["a Chat that does not close", { dead: ["close"] }, "chat"],
  ["a place with no control", { shown: { shop: { controls: 0 } } }, "shop"],
  ["a covered control", { shown: { hall: { covered: ["Shop"] } } }, "hall"],
  ["a flight that never lands", { flightMs: Infinity }, "games"],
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

it("checks only the exposed part of a sideways shelf and still reports a covered card", async () => {
  const browser = launcher();
  const { window } = new JSDOM(
    '<div style="overflow-x:clip;overflow-y:visible"><button>Hidden</button><button>Edge</button></div>',
    { runScripts: "outside-only" },
  );
  const { document } = window;
  for (const node of [document.body, document.documentElement]) {
    node.style.overflowX = "visible";
    node.style.overflowY = "visible";
  }
  document.documentElement.dataset.landed = "skins";
  window.innerWidth = SHORT.width;
  window.innerHeight = SHORT.height;
  const box = (left, right) => () => ({ left, right, top: 200, bottom: 300, width: right - left, height: 100 });
  const shelf = document.querySelector("div");
  shelf.getBoundingClientRect = box(20, 320);
  const [hidden, edge] = document.querySelectorAll("button");
  hidden.getBoundingClientRect = box(-80, 20);
  edge.getBoundingClientRect = box(300, 400);
  const hits = [];
  document.elementFromPoint = (x, y) => {
    hits.push([x, y]);
    return shelf;
  };
  const read = browser.read;
  browser.read = (script) =>
    browser.page.path === "/cosmetics" && script.includes("elementFromPoint")
      ? JSON.parse(window.eval(script))
      : read(script);
  try {
    const verdict = await play(browser);
    expect(verdict.reason).toBe("skins: Edge stand covered");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(([x, y]) => x === 310 && y === 250)).toBe(true);
  } finally {
    window.close();
  }
});
