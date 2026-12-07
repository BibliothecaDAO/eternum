import { existsSync, readFileSync, rmSync } from "node:fs";
import { readUntil } from "./wait.mjs";

/**
 * How a player gets into the steps' game: signed in through Connect as a player is (the bar's Connect, their email,
 * Send code, the code from the mail), then through the home page's card, with the browser's own click on its call to
 * action.
 */

const POLL_MS = 500;
const PAGE_WAIT_MS = 30_000;
const DAY_SUMMARY = "[data-day-end]";
export const DAY_SUMMARY_GO_ON = `${DAY_SUMMARY} button[data-kind="primary"]`;
export const ENTRY_DAY_SUMMARY_WAIT_MS = 3_000;
// A sign-in code stops working ten minutes after it is sent.
const SIGN_IN_CODE_WAIT_MS = 10 * 60_000;
const EMAIL_FIELD = 'input[type="email"]';
const CODE_FIELD = 'input[autocomplete="one-time-code"]';
export const ENTRY_BUTTON = "[data-playtest-entry]";

/**
 * Signs the profile in from the home page, which shows the session in its bar: a signed-in player's place shows them,
 * a signed-out one's reads Connect, which opens the Connect window and its email field. The runner reads no mail: it
 * asks for the code on stderr and waits for whoever runs it to write the code to `codeFile`. Returns "kept" or
 * "signed in"; the home page is to be opened again after.
 */
export async function signInIfSignedOut({ browser, owner, email, baseUrl, codeFile, requireExisting = false }) {
  browser.run(["open", new URL("/", baseUrl).href]);
  const before = await signInState(browser, owner, email, ["signed-in", "signed-out"]);
  if (before === "signed-in") return "kept";
  if (requireExisting) throw new Error("Saved player state is signed out; no sign-in code was sent");
  browser.run(["click", CONNECT_PLACE]);
  await waitUntil(owner, () => browser.read(isShown(EMAIL_FIELD)), "Connect opened no email field");
  browser.run(["fill", EMAIL_FIELD, email]);
  browser.click("Send code");
  await waitUntil(owner, () => browser.read(isShown(CODE_FIELD)), `no code field after sending a code to ${email}`);
  browser.run(["type", CODE_FIELD, await waitForSignInCode(owner, email, codeFile)]);
  await signInState(browser, owner, email, ["signed-in"]);
  return "signed in";
}

/**
 * Waits for the home page to answer with one of `awaited`: its bar shows the signed-in player, or Connect. A test
 * account is never set up by a run: one Connect asks to claim a name is refused.
 */
async function signInState(browser, owner, email, awaited) {
  let state = null;
  const answered = () => (state = browser.read(SIGN_IN_STATE)) === "claim-name" || awaited.includes(state);
  await waitUntil(owner, answered, `the home page gave ${email} none of ${awaited.join(", ")}`);
  if (state === "claim-name") throw new Error(`${email} has no name: Connect asks to claim one, not a test account`);
  return state;
}

/**
 * The bar's Connect, by what it does (`data-action="connect"`, src/shell/frame/tabs.tsx): the You place while no one is
 * signed in, whatever its word or its place among the others.
 */
export const CONNECT_PLACE = '[data-action="connect"]';

const SESSION_READ = "/api/auth/get-session";
const SESSION_APPLIED_MS = 1_000;

export const SIGN_IN_STATE = `JSON.stringify(
  [...document.querySelectorAll("button")].some((button) => button.textContent.trim() === "Save name")
    ? "claim-name"
    : document.querySelector('[data-role="tab"][data-player]')
      ? "signed-in"
      : document.querySelector(${JSON.stringify(CONNECT_PLACE)}) &&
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
 * Enters the steps' game from its card on the home page, closing what opens over the page first: the card's call to
 * action (Frontier's Resume or Play free, a seated Blitz's Enter) once it is enabled, clicked by the browser as a
 * player's pointer is. Boot is measured from that click as the page received it.
 */
export async function enterAsPlayer(browser, owner, timeoutMs, { card, game }) {
  // Orders tap tiles at the default zoom's offsets; a zoom an earlier session left in this profile is cleared first.
  const clearedZoom = browser.read(CLEAR_STORED_ZOOM_EXPRESSION);
  const entry = await findHomeCardEntry(browser, owner, timeoutMs, { card, game });
  browser.run(["click", ENTRY_BUTTON]);
  const click = browser.read(trustedPointerDownSince(entry.t));
  if (!click) throw new Error(`the click on ${entry.entry} never reached the page`);
  return { ...entry, t: click.t, clearedZoom };
}

/**
 * The steps' game's card on the home page, once its call to action is enabled, closing what opens over the page first;
 * the call to action is marked as ENTRY_BUTTON for the browser to click.
 */
export async function findHomeCardEntry(browser, owner, timeoutMs, { card, game }) {
  const readEntry = async () => {
    await continueWithoutWallet(browser, owner);
    const entry = browser.read(markHomeCardEntryExpression(card, game));
    if (!entry) browser.press("Escape");
    return entry;
  };
  const entry = await readUntil(readEntry, Boolean, timeoutMs, { everyMs: POLL_MS, pause: owner.sleep });
  if (!entry) throw new Error(`No card for game ${game.gameId} to ${card.verbs.join(" or ")} on the home page`);
  return entry;
}

export const STANDING_POPUP = '[role="dialog"][data-standing-popup]';

export async function answerStandingPrompts(browser, owner) {
  return {
    wallet: await continueWithoutWallet(browser, owner),
    standing: await declineStandingPopup(browser),
    day: await continuePastTheDaySummary(browser, owner),
  };
}

export async function declineStandingPopup(browser) {
  const shown = () =>
    browser.read(
      `JSON.stringify(document.querySelector(${JSON.stringify(STANDING_POPUP)})?.dataset.standingPopup ?? false)`,
    );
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

/**
 * Marks the enter step and tags the card's call to action for the browser's click: on the play item naming the game
 * (`data-play-item` ends in its chain and game), the verb named one of `card.verbs` (`data-play-verb`), enabled.
 * Returns the mark with the button's label, or null while the card is not shown or its button is still disabled.
 */
export const markHomeCardEntryExpression = (card, game) => `JSON.stringify((() => {
  const namesGame = (element) => {
    const [chainId, gameId] = (element.dataset.playItem ?? "").split(":").slice(-2);
    try {
      return BigInt(chainId) === BigInt(${JSON.stringify(String(game.chainId))}) && Number(gameId) === ${Number(game.gameId)};
    } catch {
      return false;
    }
  };
  const verbs = ${JSON.stringify(card.verbs)};
  const button = [...document.querySelectorAll("[data-play-item]")]
    .filter(namesGame)
    .flatMap((item) => [...item.querySelectorAll("button[data-play-verb]")])
    .find((element) => !element.disabled && verbs.includes(element.dataset.playVerb));
  if (!button) return null;
  document.querySelectorAll("${ENTRY_BUTTON}").forEach((element) => delete element.dataset.playtestEntry);
  button.dataset.playtestEntry = "";
  return { ...JSON.parse(window.__playtest.step("enter")), entry: button.textContent.trim() };
})())`;

const trustedPointerDownSince = (t) => `JSON.stringify(
  JSON.parse(window.__playtest.read(${t})).inputs.find((input) => input.type === "pointerdown" && input.trusted) ?? null,
)`;

const isShown = (selector) => `Boolean(document.querySelector(${JSON.stringify(selector)}))`;

async function waitUntil(owner, check, failure) {
  if (!(await readUntil(check, Boolean, PAGE_WAIT_MS, { pause: owner.sleep }))) throw new Error(failure);
}
