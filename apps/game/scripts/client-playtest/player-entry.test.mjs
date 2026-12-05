import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";

import { ALERTS_POPUP, INVITE_POPUP_TITLE } from "../../src/ui/design-system/kit/words";
import {
  STANDING_POPUP,
  answerStandingPrompts,
  continuePastTheDaySummary,
  continueWithoutWallet,
  ENTRY_DAY_SUMMARY_WAIT_MS,
  findHomeCardEntry,
  CONNECT_PLACE,
  markHomeCardEntryExpression,
  SIGN_IN_STATE,
  signInIfSignedOut,
} from "./player-entry.mjs";
import { STEP_SETS } from "./steps.mjs";

/**
 * The runner's sign-in and entry find the app's controls by what they do, as the app marks them: Connect by
 * `data-action="connect"` (src/shell/frame/tabs.tsx), a game's step by its card (`data-play-item`) and its verb's name
 * (`data-play-verb`, src/shell/play/play-item.tsx), whatever their words or positions (playtest 29 October 2026, B1 and
 * B2: the first header tab became Chat, and the card's heading became its lockup's image).
 */
const page = (html) => {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, { runScripts: "outside-only" });
  dom.window.__playtest = { step: (name) => JSON.stringify({ step: name, t: 7 }) };
  return dom;
};

const FRONTIER_GAME = { chainId: "0x1ab9", gameId: 1 };
const frontierCard = STEP_SETS.actions.game.card;
const blitzCard = STEP_SETS["blitz-orders"].game.card;

describe("the runner's Connect", () => {
  it("is the bar's Connect, not the first place in it", () => {
    const dom = page(`<header>
      <button data-role="tab">Chat</button>
      <button data-role="tab" data-action="connect">Connect</button>
    </header>`);
    expect(dom.window.document.querySelector(CONNECT_PLACE).textContent).toBe("Connect");
  });
});

describe("the runner's entry", () => {
  const home = (verb, { disabled = false } = {}) =>
    page(`<div data-play-item="0x1ab9:2"><button data-play-verb="resume">Resume</button></div>
      <div data-play-item="0x1ab9:1"><h3><img alt="Frontier"></h3>
        <button data-play-verb="${verb}"${disabled ? " disabled" : ""}>${verb === "resume" ? "Resume" : "Watch"}</button>
      </div>`);

  it("presses the game's own card's verb by its name, and marks it for the browser's click", () => {
    const dom = home("resume");
    const entry = JSON.parse(dom.window.eval(markHomeCardEntryExpression(frontierCard, FRONTIER_GAME)));
    expect(entry).toEqual({ step: "enter", t: 7, entry: "Resume" });
    const marked = [...dom.window.document.querySelectorAll("[data-playtest-entry]")];
    expect(marked.map((button) => button.closest("[data-play-item]").dataset.playItem)).toEqual(["0x1ab9:1"]);
  });

  it("waits while the verb is disabled, or is not one the steps take", () => {
    expect(
      JSON.parse(
        home("resume", { disabled: true }).window.eval(markHomeCardEntryExpression(frontierCard, FRONTIER_GAME)),
      ),
    ).toBeNull();
    expect(JSON.parse(home("watch").window.eval(markHomeCardEntryExpression(frontierCard, FRONTIER_GAME)))).toBeNull();
  });

  it("enters a seated Blitz by its Enter, which Frontier's steps never press", () => {
    const seated = () => page(`<div data-play-item="0x1ab9:1"><button data-play-verb="enter">Enter</button></div>`);
    expect(JSON.parse(seated().window.eval(markHomeCardEntryExpression(blitzCard, FRONTIER_GAME)))).toMatchObject({
      entry: "Enter",
    });
    expect(JSON.parse(seated().window.eval(markHomeCardEntryExpression(frontierCard, FRONTIER_GAME)))).toBeNull();
  });
});

describe("the home page's answer to who is signed in", () => {
  const answer = (html, sessionReads) => {
    const dom = page(html);
    dom.window.performance.getEntriesByType = () => sessionReads;
    dom.window.performance.now = () => 5_000;
    return JSON.parse(dom.window.eval(SIGN_IN_STATE));
  };
  const CONNECT = `<button data-role="tab" data-action="connect">Connect</button>`;
  const sessionRead = (responseEnd) => ({ name: "https://dev.test/api/auth/get-session", responseEnd });

  it("does not read the bar's Connect as signed out before the page has its session", () => {
    expect(answer(CONNECT, [])).toBeNull();
    expect(answer(CONNECT, [sessionRead(4_800)])).toBeNull();
    expect(answer(CONNECT, [{ name: "https://dev.test/api/chat", responseEnd: 100 }])).toBeNull();
  });

  it("reads signed out once the session answered and Connect stayed, and signed in from the player's place", () => {
    expect(answer(CONNECT, [sessionRead(1_000)])).toBe("signed-out");
    expect(answer(`<a data-role="tab" data-player="true">You</a>`, [])).toBe("signed-in");
  });
});

it("refuses an expired saved state without sending another email code", async () => {
  const browser = { run: vi.fn(), read: () => "signed-out", click: vi.fn() };
  await expect(
    signInIfSignedOut({
      browser,
      owner: { throwIfCancelled() {} },
      email: "saved@test",
      baseUrl: "https://dev.test",
      requireExisting: true,
    }),
  ).rejects.toThrow("no sign-in code was sent");
  expect(browser.run.mock.calls).toEqual([[["open", "https://dev.test/"]]]);
  expect(browser.click).not.toHaveBeenCalled();
});

describe("the optional wallet invitation", () => {
  it("closes the invitation before returning an already enabled home-card entry", async () => {
    const dom = page(`<div data-play-item="0x1ab9:1"><button data-play-verb="resume">Resume</button></div>
      <section role="dialog" aria-label="Your wallet"><button aria-label="Close">Close</button></section>`);
    const run = vi.fn(([action, selector]) => {
      expect(action).toBe("click");
      dom.window.document.querySelector(selector).closest("section").remove();
    });
    const browser = {
      read: (expression) => {
        const value = dom.window.eval(expression);
        return typeof value === "string" ? JSON.parse(value) : value;
      },
      run,
    };
    const entry = await findHomeCardEntry(browser, { sleep: vi.fn() }, 1_000, {
      card: frontierCard,
      game: FRONTIER_GAME,
    });
    expect(entry).toEqual({ step: "enter", t: 7, entry: "Resume" });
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
    const browser = { read: (expression) => dom.window.eval(expression), run };
    expect(await continueWithoutWallet(browser, { sleep: vi.fn() })).toBe(true);
    expect(run).toHaveBeenCalledOnce();
    expect(dom.window.document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("leaves other dialogs open", async () => {
    const dom = page(
      '<section role="dialog" aria-label="Your name"><button aria-label="Close">Close</button></section>',
    );
    const browser = { read: (expression) => dom.window.eval(expression), run: vi.fn() };
    expect(await continueWithoutWallet(browser, { sleep: vi.fn() })).toBe(false);
    expect(browser.run).not.toHaveBeenCalled();
    expect(dom.window.document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});

describe("a turned day's summary over the map", () => {
  it("is continued and reported as shown", async () => {
    const dom = page(
      '<div data-day-end="summary"><button data-kind="secondary">Share your day</button><button data-kind="primary">Go on</button></div>',
    );
    const run = vi.fn(([action, selector]) => {
      expect([action, dom.window.document.querySelector(selector).textContent]).toEqual(["click", "Go on"]);
      dom.window.document.querySelector("[data-day-end]").remove();
    });
    const browser = { read: (expression) => dom.window.eval(expression), run, press: vi.fn(), click: vi.fn() };
    expect(await answerStandingPrompts(browser, { sleep: vi.fn() })).toEqual({
      wallet: false,
      alerts: false,
      day: true,
    });
    expect(run).toHaveBeenCalledOnce();
  });

  it("is waited for at entry, where it rises once the player's history answers", async () => {
    const dom = page("<main></main>");
    const historyAnswers = vi.fn(() => {
      dom.window.document.body.innerHTML =
        '<div data-day-end="summary"><button data-kind="primary">Go on</button></div>';
    });
    const run = vi.fn(() => dom.window.document.querySelector("[data-day-end]").remove());
    const browser = { read: (expression) => dom.window.eval(expression), run, press: vi.fn(), click: vi.fn() };
    expect(await continuePastTheDaySummary(browser, { sleep: historyAnswers }, ENTRY_DAY_SUMMARY_WAIT_MS)).toBe(true);
    expect(historyAnswers).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledWith(["click", '[data-day-end] button[data-kind="primary"]']);
  });

  it("is not waited for before a step, where the page shows none", async () => {
    const dom = page("<main></main>");
    const sleep = vi.fn();
    const browser = { read: (expression) => dom.window.eval(expression), run: vi.fn(), press: vi.fn(), click: vi.fn() };
    expect(await continuePastTheDaySummary(browser, { sleep })).toBe(false);
    expect(sleep).not.toHaveBeenCalled();
    expect(browser.run).not.toHaveBeenCalled();
  });
});

describe("a standing popup over a clear map", () => {
  const popup = (title) =>
    `<section role="dialog" aria-label="${title}" data-standing-popup><button>Not now</button></section>`;
  const pageWith = (html) => {
    const dom = page(html);
    const press = vi.fn((key) => {
      expect(key).toBe("Escape");
      dom.window.document.querySelector(STANDING_POPUP)?.remove();
    });
    return { dom, browser: { read: (expression) => dom.window.eval(expression), run: vi.fn(), press } };
  };

  it.each([ALERTS_POPUP.title, INVITE_POPUP_TITLE])("%s is declined with Escape and reported by its title", async (title) => {
    const { dom, browser } = pageWith(popup(title));
    expect(await answerStandingPrompts(browser, { sleep: vi.fn() })).toEqual({
      wallet: false,
      standing: title,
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
