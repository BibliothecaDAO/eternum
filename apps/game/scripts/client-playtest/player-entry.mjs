import { existsSync, readFileSync, rmSync } from "node:fs";
import { wordAt } from "../words-table.mjs";
import { readUntil } from "./wait.mjs";

/**
 * How a player gets into the steps' game: signed in from home as a player is (Sign in, their email, Send code, the
 * code from the mail), then through home's Play and the islands' Enter, with the browser's own clicks.
 */

const POLL_MS = 500;
const PAGE_WAIT_MS = 30_000;
const DAY_SUMMARY = "[data-day-end]";
export const DAY_SUMMARY_GO_ON = `${DAY_SUMMARY} button[data-kind="primary"]`;
export const ENTRY_DAY_SUMMARY_WAIT_MS = 3_000;
// A sign-in code stops working ten minutes after it is sent.
const SIGN_IN_CODE_WAIT_MS = 10 * 60_000;
const EMAIL_FIELD = 'input[autocomplete="email"]';
const CODE_FIELD = 'input[autocomplete="one-time-code"]';
export const ENTRY_BUTTON = "[data-playtest-entry]";

/**
 * Signs the profile in from the home page: it shows a signed-in player their nameplate, a signed-out one Sign in,
 * which opens the sign-in window and its email field. The runner reads no mail: it
 * asks for the code on stderr and waits for whoever runs it to write the code to `codeFile`. Returns "kept" or
 * "signed in"; the home page is to be opened again after.
 */
export async function signInIfSignedOut({ browser, owner, email, baseUrl, codeFile, requireExisting = false }) {
  browser.run(["open", new URL("/", baseUrl).href]);
  const before = await signInState(browser, owner, email, ["signed-in", "signed-out"]);
  if (before === "signed-in") return "kept";
  if (requireExisting) throw new Error("Saved player state is signed out; no sign-in code was sent");
  browser.click(wordAt("app.signIn"));
  await waitUntil(owner, () => browser.read(isShown(EMAIL_FIELD)), "Sign in opened no email field");
  browser.run(["fill", EMAIL_FIELD, email]);
  browser.click("Send code");
  await waitUntil(owner, () => browser.read(isShown(CODE_FIELD)), `no code field after sending a code to ${email}`);
  browser.run(["type", CODE_FIELD, await waitForSignInCode(owner, email, codeFile)]);
  await signInState(browser, owner, email, ["signed-in"]);
  return "signed in";
}

/**
 * Waits for the home page to answer with one of `awaited`: the signed-in player's nameplate, or Sign in. A test
 * account is never set up by a run: one the window asks to claim a name is refused.
 */
async function signInState(browser, owner, email, awaited) {
  let state = null;
  const answered = () => (state = browser.read(SIGN_IN_STATE)) === "claim-name" || awaited.includes(state);
  await waitUntil(owner, answered, `the home page gave ${email} none of ${awaited.join(", ")}`);
  if (state === "claim-name") throw new Error(`${email} has no name: the page asks to claim one, not a test account`);
  return state;
}

const SESSION_READ = "/api/auth/get-session";
const SESSION_APPLIED_MS = 1_000;

const NAMEPLATE = 'a[href="/profile"]';

const buttonNamed = (word) =>
  `[...document.querySelectorAll("button")].some((button) => button.textContent.trim() === ${JSON.stringify(word)})`;

export const SIGN_IN_STATE = `JSON.stringify(
  ${buttonNamed(wordAt("signIn.claimName"))}
    ? "claim-name"
    : document.querySelector(${JSON.stringify(NAMEPLATE)})
      ? "signed-in"
      : ${buttonNamed(wordAt("app.signIn"))} &&
          performance
            .getEntriesByType("resource")
            .some(
              (read) =>
                new URL(read.name).pathname === ${JSON.stringify(SESSION_READ)} &&
                read.responseEnd > 0 &&
                read.responseEnd < performance.now() - ${SESSION_APPLIED_MS},
            )
        ? "signed-out"
        : null,
)`;

async function waitForSignInCode(owner, email, codeFile) {
  rmSync(codeFile, { force: true });
  console.error(JSON.stringify({ signInCode: { email, writeTo: codeFile } }));
  const handedIn = await readUntil(() => existsSync(codeFile), Boolean, SIGN_IN_CODE_WAIT_MS, {
    everyMs: POLL_MS,
    pause: owner.sleep,
  });
  if (!handedIn) throw new Error(`no sign-in code for ${email} in 10 minutes`);
  const code = readFileSync(codeFile, "utf8").trim();
  // A used code is no evidence; it is not kept beside the run's.
  rmSync(codeFile);
  return code;
}

/**
 * Enters the steps' game as a player does, closing what opens over the page first: home's Play, then the islands' Enter,
 * clicked by the browser as a player's pointer is. Boot is measured from that last click as the page received it.
 */
export async function enterAsPlayer(browser, owner, timeoutMs, game) {
  // Orders tap tiles at the default zoom's offsets; a zoom an earlier session left in this profile is cleared first.
  const clearedZoom = browser.read(CLEAR_STORED_ZOOM_EXPRESSION);
  const entry = await findGameEntry(browser, owner, timeoutMs, game);
  browser.run(["click", ENTRY_BUTTON]);
  const click = browser.read(trustedPointerDownSince(entry.t));
  if (!click) throw new Error(`the click on ${entry.entry} never reached the page`);
  return { ...entry, t: click.t, clearedZoom };
}

/**
 * The link into the steps' game, closing what opens over the page first and walking from home to the islands; a game
 * that is not the one shown is looked for among the island's games. The link is marked as ENTRY_BUTTON for the browser
 * to click.
 */
export async function findGameEntry(browser, owner, timeoutMs, game) {
  let looked = 0;
  const readEntry = async () => {
    await continueWithoutWallet(browser, owner);
    const entry = browser.read(markGameEntryExpression(game));
    if (entry) return entry;
    if (browser.read(isShown(PLAY_LINK))) browser.run(["click", PLAY_LINK]);
    else if (!browser.read(showNextGame(looked++))) browser.press("Escape");
    return null;
  };
  const entry = await readUntil(readEntry, Boolean, timeoutMs, { everyMs: POLL_MS, pause: owner.sleep });
  if (!entry) throw new Error(`The islands offer no way into game ${game.gameId}`);
  return entry;
}

export const STANDING_POPUP = '[role="dialog"][data-message]';

export async function answerStandingPrompts(browser, owner) {
  return {
    wallet: await continueWithoutWallet(browser, owner),
    standing: await declineStandingPopup(browser),
    day: await continuePastTheDaySummary(browser, owner),
  };
}

export async function declineStandingPopup(browser) {
  const shown = () =>
    browser.read(`JSON.stringify(document.querySelector(${JSON.stringify(STANDING_POPUP)})?.dataset.message ?? false)`);
  const declined = shown();
  if (!declined) return false;
  browser.press("Escape");
  if (await readUntil(shown, (open) => !open, PAGE_WAIT_MS))
    throw new Error(`the popup ${declined} did not close on Escape`);
  return declined;
}

/** Closes the optional wallet invitation through its visible close button before playing the map. */
export async function continueWithoutWallet(browser, owner) {
  const prompt = '[role="dialog"][aria-label="Your wallet"]';
  if (!browser.read(`Boolean(document.querySelector(${JSON.stringify(prompt)}))`)) return false;
  browser.run(["click", `${prompt} button[aria-label="Close"]`]);
  await waitUntil(
    owner,
    () => !browser.read(`Boolean(document.querySelector(${JSON.stringify(prompt)}))`),
    "the wallet invitation did not close",
  );
  return true;
}

/**
 * A new day opens on the last one's summary card, over the map; a player reads it and continues. Returns whether it
 * was shown.
 */
export async function continuePastTheDaySummary(browser, owner, waitMs = 0) {
  const shown = () => browser.read(isShown(DAY_SUMMARY));
  const offered = () => browser.read(isShown(DAY_SUMMARY_GO_ON));
  if (!(await readUntil(offered, Boolean, waitMs, { everyMs: POLL_MS, pause: owner.sleep }))) return false;
  browser.run(["click", DAY_SUMMARY_GO_ON]);
  await waitUntil(owner, () => !shown(), "the day's summary did not lift after its button");
  return true;
}

const CLEAR_STORED_ZOOM_EXPRESSION = `JSON.stringify((() => {
  const stored = localStorage.getItem("eternum-camera-zoom");
  localStorage.removeItem("eternum-camera-zoom");
  return stored;
})())`;

export const inThePlace = (link) => `html[data-screen-holder="place"] ${link}:not([data-opening])`;

export const PLAY_LINK = inThePlace('a[href="/islands"]');

const showNextGame = (looked) => `JSON.stringify((() => {
  const games = [...document.querySelectorAll('[role="tablist"] [role="tab"]')];
  games[${looked} % games.length]?.click();
  return games.length > 0;
})())`;

/**
 * Marks the enter step and tags the link into the game for the browser's click: the one whose address names its chain
 * and game (`/g/<chain>/<game>`). Returns the mark with the link's words, or null while no such link is shown.
 */
export const markGameEntryExpression = (game) => `JSON.stringify((() => {
  const namesGame = (link) => {
    const [, page, chainId, gameId] = link.pathname.split("/");
    try {
      return page === "g" && BigInt(chainId) === BigInt(${JSON.stringify(String(game.chainId))}) && Number(gameId) === ${Number(game.gameId)};
    } catch {
      return false;
    }
  };
  const link = [...document.querySelectorAll("a[href]")].find(namesGame);
  if (!link) return null;
  document.querySelectorAll("${ENTRY_BUTTON}").forEach((element) => delete element.dataset.playtestEntry);
  link.dataset.playtestEntry = "";
  return { ...JSON.parse(window.__playtest.step("enter")), entry: link.getAttribute("aria-label") ?? link.textContent.trim() };
})())`;

const trustedPointerDownSince = (t) => `JSON.stringify(
  JSON.parse(window.__playtest.read(${t})).inputs.find((input) => input.type === "pointerdown" && input.trusted) ?? null,
)`;

const isShown = (selector) => `Boolean(document.querySelector(${JSON.stringify(selector)}))`;

async function waitUntil(owner, check, failure) {
  if (!(await readUntil(check, Boolean, PAGE_WAIT_MS, { pause: owner.sleep }))) throw new Error(failure);
}
