import { JSDOM } from "jsdom";
import { STANDING_PROMPTS } from "@realms-world/identity";
import { describe, expect, it, vi } from "vitest";

import {
  STANDING_POPUP,
  answerStandingPrompts,
  continuePastTheDaySummary,
  continueWithoutWallet,
  ENTRY_DAY_SUMMARY_WAIT_MS,
  findGameEntry,
  markGameEntryExpression,
  PLAY_LINK,
  SIGN_IN_STATE,
  signInIfSignedOut,
} from "./player-entry.mjs";
import { wordAt } from "../words-table.mjs";
import { readOf } from "./browser-session.mjs";

const page = (html) => {
  const dom = new JSDOM(`<!doctype html><html data-screen-holder="place"><body>${html}</body></html>`, {
    runScripts: "outside-only",
    url: "https://dev.test/",
  });
  dom.window.__playtest = { step: (name) => JSON.stringify({ step: name, t: 7 }) };
  return dom;
};

const readsLikeTheBrowser = (dom) => (expression) => readOf(JSON.stringify(dom.window.eval(expression)));

const FRONTIER_GAME = { chainId: "0x1ab9", gameId: 1 };
const ENTER_WORD = wordAt("app.enter");
const link = (href, phrase) => `<a href="${href}" aria-label="${phrase}">${phrase}</a>`;
const PLAY = link("/play", wordAt("app.play"));
const SAID = `${ENTER_WORD}, Frontier`;
const ENTER = link("/g/0x1ab9/1", SAID);
const INBOX = link("/g/0x1ab9/1#inbox", wordAt("inbox.title"));

const playsOn = (dom, answers = {}) =>
  vi.fn(([action, selector]) => {
    expect(action).toBe("click");
    const pressed = dom.window.document.querySelector(selector);
    const next = answers[pressed.getAttribute("href")];
    if (next) dom.window.document.body.innerHTML = next;
    else pressed.closest("section")?.remove();
  });

describe("the runner's entry", () => {
  it("marks the link whose address is the game's, and no other game's", () => {
    const dom = page(`${link("/g/0x1ab9/2", ENTER_WORD)}${ENTER}`);
    expect(JSON.parse(dom.window.eval(markGameEntryExpression(FRONTIER_GAME)))).toEqual({
      step: "enter",
      t: 7,
      entry: SAID,
    });
    const marked = [...dom.window.document.querySelectorAll("[data-playtest-entry]")];
    expect(marked.map((link) => link.getAttribute("href"))).toEqual(["/g/0x1ab9/1"]);
  });

  it.each([ENTER_WORD, wordAt("homeStep.found")])("presses %s, not another link to the game's address", (phrase) => {
    const dom = page(`${INBOX}${link("/g/0x1ab9/1", phrase)}`);
    expect(JSON.parse(dom.window.eval(markGameEntryExpression(FRONTIER_GAME)))).toMatchObject({ entry: phrase });
  });

  it("waits while the only link to the game's address is another place's", () => {
    const dom = page(INBOX);
    expect(JSON.parse(dom.window.eval(markGameEntryExpression(FRONTIER_GAME)))).toBeNull();
  });

  it("waits while no link leads into the game", () => {
    const dom = page(`${PLAY}${link("/g/0x1ab9/2", ENTER_WORD)}`);
    expect(JSON.parse(dom.window.eval(markGameEntryExpression(FRONTIER_GAME)))).toBeNull();
  });

  it("walks from home to Games, and leaves the last press to the caller", async () => {
    const dom = page(PLAY);
    const run = playsOn(dom, { "/play": ENTER });
    const browser = { read: readsLikeTheBrowser(dom), run, press: vi.fn() };
    const entry = await findGameEntry(browser, { sleep: vi.fn() }, 1_000, FRONTIER_GAME);
    expect(entry).toEqual({ step: "enter", t: 7, entry: SAID });
    expect(run.mock.calls).toEqual([[["click", PLAY_LINK]]]);
  });

  it("presses Play only once the first screen has lifted off it", async () => {
    const dom = page(PLAY);
    const { dataset } = dom.window.document.documentElement;
    dataset.bootCover = "opening";
    const covered = [];
    const press = playsOn(dom, { "/play": ENTER });
    const run = (command) => {
      covered.push(dataset.bootCover);
      press(command);
    };
    const sleep = vi.fn(() => sleep.mock.calls.length === 3 && delete dataset.bootCover);
    await findGameEntry({ read: readsLikeTheBrowser(dom), run, press: vi.fn() }, { sleep }, 1_000, FRONTIER_GAME);
    expect(covered).toEqual([undefined]);
  });

  it("takes no way into the game that the first screen still covers", async () => {
    const dom = page(ENTER);
    const { dataset } = dom.window.document.documentElement;
    dataset.bootCover = "opening";
    const sleep = vi.fn(() => sleep.mock.calls.length === 3 && delete dataset.bootCover);
    const browser = { read: readsLikeTheBrowser(dom), run: vi.fn(), press: vi.fn() };
    await findGameEntry(browser, { sleep }, 1_000, FRONTIER_GAME);
    expect(sleep).toHaveBeenCalledTimes(3);
  });

  it("leaves a place that is still loading alone until its way in stands, for Escape is Back there", async () => {
    const dom = page(PLAY);
    const run = playsOn(dom, { "/play": `<div role="status">Games</div><button>Back</button>` });
    const press = vi.fn(() => (dom.window.document.body.innerHTML = PLAY));
    const looks = vi.fn(() => looks.mock.calls.length === 3 && (dom.window.document.body.innerHTML = ENTER));
    const browser = { read: readsLikeTheBrowser(dom), run, press };
    const entry = await findGameEntry(browser, { sleep: looks }, 1_000, FRONTIER_GAME);
    expect(entry).toEqual({ step: "enter", t: 7, entry: SAID });
    expect(run.mock.calls).toEqual([[["click", PLAY_LINK]]]);
    expect(press).not.toHaveBeenCalled();
  });

  it("closes a popup that stands over the page with one Escape before it goes on", async () => {
    const dom = page(`${PLAY}<section role="dialog" data-message="alerts"></section>`);
    const run = playsOn(dom, { "/play": ENTER });
    const press = vi.fn(() => dom.window.document.querySelector(STANDING_POPUP).remove());
    const browser = { read: readsLikeTheBrowser(dom), run, press };
    const entry = await findGameEntry(browser, { sleep: vi.fn() }, 1_000, FRONTIER_GAME);
    expect(entry).toEqual({ step: "enter", t: 7, entry: SAID });
    expect(press.mock.calls).toEqual([["Escape"]]);
  });
});

describe("the home page's answer to who is signed in", () => {
  const answer = (html, sessionReads) => {
    const dom = page(html);
    dom.window.performance.getEntriesByType = () => sessionReads;
    dom.window.performance.now = () => 5_000;
    return JSON.parse(dom.window.eval(SIGN_IN_STATE));
  };
  const SIGN_IN = `<button>${wordAt("app.signIn")}</button>`;
  const sessionRead = (responseEnd) => ({ name: "https://dev.test/api/auth/get-session", responseEnd });

  it("does not read Sign in as signed out before the page has its session", () => {
    expect(answer(SIGN_IN, [])).toBeNull();
    expect(answer(SIGN_IN, [sessionRead(4_800)])).toBeNull();
    expect(answer(SIGN_IN, [{ name: "https://dev.test/api/chat", responseEnd: 100 }])).toBeNull();
  });

  it("reads signed out once the session answered and Sign in stayed, and signed in from the player's nameplate", () => {
    expect(answer(SIGN_IN, [sessionRead(1_000)])).toBe("signed-out");
    expect(answer(link("/profile", `Maelis, ${wordAt("hall.title")}`), [])).toBe("signed-in");
    expect(answer(link("/profile", wordAt("inbox.title")), [])).toBeNull();
  });
});

it("ends at once on a signed-out page that may ask for no code, naming who is signed out", async () => {
  const browser = { run: vi.fn(), read: () => "signed-out", click: vi.fn() };
  await expect(
    signInIfSignedOut({
      browser,
      owner: { throwIfCancelled() {} },
      email: "saved@test",
      baseUrl: "https://dev.test",
      requireExisting: true,
    }),
  ).rejects.toThrow("signed out as saved@test");
  expect(browser.run.mock.calls).toEqual([[["open", "https://dev.test/"]]]);
  expect(browser.click).not.toHaveBeenCalled();
});

it("presses Sign in only once the first screen has lifted off it", async () => {
  const dom = page(`<button>${wordAt("app.signIn")}</button>`);
  const { dataset } = dom.window.document.documentElement;
  dataset.bootCover = "opening";
  dom.window.performance.getEntriesByType = () => [
    { name: "https://dev.test/api/auth/get-session", responseEnd: 1_000 },
  ];
  dom.window.performance.now = () => 5_000;
  const covered = [];
  const pressed = new Error("Sign in was pressed");
  const click = vi.fn(() => {
    covered.push(dataset.bootCover);
    throw pressed;
  });
  const sleep = vi.fn(() => sleep.mock.calls.length === 3 && delete dataset.bootCover);
  const signIn = signInIfSignedOut({
    browser: { run: vi.fn(), read: readsLikeTheBrowser(dom), click },
    owner: { sleep },
    email: "new@test",
    baseUrl: "https://dev.test",
  });
  await expect(signIn).rejects.toBe(pressed);
  expect(click).toHaveBeenCalledWith(wordAt("app.signIn"));
  expect(covered).toEqual([undefined]);
});

describe("the optional wallet invitation", () => {
  it("closes the invitation before returning the way in", async () => {
    const dom = page(`${ENTER}
      <section role="dialog" aria-label="Your wallet"><button aria-label="Close">Close</button></section>`);
    const run = playsOn(dom);
    const browser = { read: readsLikeTheBrowser(dom), run, press: vi.fn() };
    const entry = await findGameEntry(browser, { sleep: vi.fn() }, 1_000, FRONTIER_GAME);
    expect(entry).toEqual({ step: "enter", t: 7, entry: SAID });
    expect(run).toHaveBeenCalledOnce();
    expect(dom.window.document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("closes the wallet prompt through its close control and records that it was shown", async () => {
    const dom = page(
      '<section role="dialog" aria-label="Your wallet"><button aria-label="Close">Close</button></section>',
    );
    const run = vi.fn(([action, selector]) => {
      expect(action).toBe("click");
      dom.window.document.querySelector(selector).closest("section").remove();
    });
    const browser = { read: readsLikeTheBrowser(dom), run };
    expect(await continueWithoutWallet(browser, { sleep: vi.fn() })).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(dom.window.document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("leaves other dialogs open", async () => {
    const dom = page(
      '<section role="dialog" aria-label="Your name"><button aria-label="Close">Close</button></section>',
    );
    const browser = { read: readsLikeTheBrowser(dom), run: vi.fn() };
    expect(await continueWithoutWallet(browser, { sleep: vi.fn() })).toBe(false);
    expect(browser.run).not.toHaveBeenCalled();
    expect(dom.window.document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

describe("a turned day's summary over the map", () => {
  it("is continued and reported as shown", async () => {
    const dom = page(
      '<div data-day-end="summary"><button>Share your day</button><button data-day-continue>Go on</button></div>',
    );
    const run = vi.fn(([action, selector]) => {
      expect([action, dom.window.document.querySelector(selector).textContent]).toEqual(["click", "Go on"]);
      dom.window.document.querySelector("[data-day-end]").remove();
    });
    const browser = { read: readsLikeTheBrowser(dom), run, press: vi.fn(), click: vi.fn() };
    expect(await answerStandingPrompts(browser, { sleep: vi.fn() })).toEqual({
      wallet: false,
      standing: false,
      day: true,
    });
    expect(run).toHaveBeenCalledOnce();
  });

  it("is waited for at entry, where it rises once the player's history answers", async () => {
    const dom = page("<main></main>");
    const historyAnswers = vi.fn(() => {
      dom.window.document.body.innerHTML = '<div data-day-end="summary"><button data-day-continue>Go on</button></div>';
    });
    const run = vi.fn(() => dom.window.document.querySelector("[data-day-end]").remove());
    const browser = { read: readsLikeTheBrowser(dom), run, press: vi.fn(), click: vi.fn() };
    expect(await continuePastTheDaySummary(browser, { sleep: historyAnswers }, ENTRY_DAY_SUMMARY_WAIT_MS)).toBe(true);
    expect(historyAnswers).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(["click", "[data-day-continue]"]);
  });

  it("is not waited for before a step, where the page shows none", async () => {
    const dom = page("<main></main>");
    const sleep = vi.fn();
    const browser = { read: readsLikeTheBrowser(dom), run: vi.fn(), press: vi.fn(), click: vi.fn() };
    expect(await continuePastTheDaySummary(browser, { sleep })).toBe(false);
    expect(sleep).not.toHaveBeenCalled();
    expect(browser.run).not.toHaveBeenCalled();
  });
});

describe("a standing popup over a clear map", () => {
  const popup = (prompt) =>
    `<section role="dialog" aria-label="A popup" data-message="${prompt}"><button>Not now</button></section>`;
  const pageWith = (html) => {
    const dom = page(html);
    const press = vi.fn((key) => {
      expect(key).toBe("Escape");
      dom.window.document.querySelector(STANDING_POPUP)?.remove();
    });
    return { dom, browser: { read: readsLikeTheBrowser(dom), run: vi.fn(), press } };
  };

  it.each(STANDING_PROMPTS)("%s is declined with Escape and reported by its name", async (prompt) => {
    const { dom, browser } = pageWith(popup(prompt));
    expect(await answerStandingPrompts(browser, { sleep: vi.fn() })).toEqual({
      wallet: false,
      standing: prompt,
      day: false,
    });
    expect(browser.press).toHaveBeenCalledOnce();
    expect(dom.window.document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("leaves a page without standing prompts untouched", async () => {
    const { dom, browser } = pageWith('<section role="dialog" aria-label="Army 1"></section>');
    expect(await answerStandingPrompts(browser, { sleep: vi.fn() })).toEqual({
      wallet: false,
      standing: false,
      day: false,
    });
    expect(browser.press).not.toHaveBeenCalled();
    expect(dom.window.document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
