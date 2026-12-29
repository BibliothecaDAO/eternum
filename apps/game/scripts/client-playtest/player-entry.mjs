import { existsSync, readFileSync, rmSync } from "node:fs";
import { wordAt } from "../words-table.mjs";
import { readUntil } from "./wait.mjs";

const POLL_MS = 500;
const PAGE_WAIT_MS = 30_000;
const DAY_SUMMARY = "[data-day-end]";
const DAY_SUMMARY_GO_ON = "[data-day-continue]";
export const ENTRY_DAY_SUMMARY_WAIT_MS = 3_000;
// A sign-in code stops working ten minutes after it is sent.
const SIGN_IN_CODE_WAIT_MS = 10 * 60_000;
const EMAIL_FIELD = 'input[autocomplete="email"]';
const CODE_FIELD = 'input[autocomplete="one-time-code"]';
export const ENTRY_BUTTON = "[data-playtest-entry]";

export const OPEN_PLACE = `html[data-screen-holder="place"]:not([data-boot-cover])`;

const isShown = (selector) => `Boolean(document.querySelector(${JSON.stringify(selector)}))`;

export const inThePlace = (link) => `${OPEN_PLACE} ${link}`;

const saying = (phrase) => `:is([aria-label="${phrase}"], [aria-label^="${phrase}, "])`;

export const linkSaying = (phrase) => inThePlace(`a[href]${saying(phrase)}`);

export const GAME_ENTRY = [wordAt("app.enter"), wordAt("homeStep.found")].map(linkSaying).join(", ");

export async function signInIfSignedOut({ browser, owner, email, baseUrl, codeFile, requireExisting = false }) {
  browser.run(["open", new URL("/", baseUrl).href]);
  const before = await signInState(browser, owner, email, ["signed-in", "signed-out"]);
  if (before === "signed-in") return "kept";
  if (requireExisting)
    throw new Error(`The page is signed out as ${email}: this run waits for no code, no sign-in code was sent`);
  browser.click(wordAt("app.signIn"));
  await waitUntil(owner, () => browser.read(isShown(EMAIL_FIELD)), "Sign in opened no email field");
  browser.run(["fill", EMAIL_FIELD, email]);
  browser.click("Send code");
  await waitUntil(owner, () => browser.read(isShown(CODE_FIELD)), `no code field after sending a code to ${email}`);
  browser.run(["type", CODE_FIELD, await waitForSignInCode(owner, email, codeFile)]);
  await signInState(browser, owner, email, ["signed-in"]);
  return "signed in";
}

async function signInState(browser, owner, email, awaited) {
  let state = null;
  const answered = () => (state = browser.read(SIGN_IN_STATE)) === "claim-name" || awaited.includes(state);
  await waitUntil(owner, answered, `the home page gave ${email} none of ${awaited.join(", ")}`);
  if (state === "claim-name") throw new Error(`${email} has no name: the page asks to claim one, not a test account`);
  return state;
}

const SESSION_READ = "/api/auth/get-session";
const SESSION_APPLIED_MS = 1_000;

export const NAMEPLATE = `a[href][aria-label$=", ${wordAt("hall.title")}"]`;

const buttonNamed = (word) =>
  `[...document.querySelectorAll("button")].some((button) => button.textContent.trim() === ${JSON.stringify(word)})`;

export const SIGN_IN_STATE = `JSON.stringify(
  ${buttonNamed(wordAt("signIn.claimName"))}
    ? "claim-name"
    : document.querySelector(${JSON.stringify(NAMEPLATE)})
      ? "signed-in"
      : ${isShown(OPEN_PLACE)} &&
          ${buttonNamed(wordAt("app.signIn"))} &&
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

export async function enterAsPlayer(browser, owner, timeoutMs, game) {
  // Orders tap tiles at the default zoom's offsets; a zoom an earlier session left in this profile is cleared first.
  const clearedZoom = browser.read(CLEAR_STORED_ZOOM_EXPRESSION);
  const entry = await findGameEntry(browser, owner, timeoutMs, game);
  browser.run(["click", ENTRY_BUTTON]);
  const click = browser.read(trustedPointerDownSince(entry.t));
  if (!click) throw new Error(`the click on ${entry.entry} never reached the page`);
  return { ...entry, t: click.t, clearedZoom };
}

export async function findGameEntry(browser, owner, timeoutMs, game) {
  const readEntry = async () => {
    if (!browser.read(isShown(OPEN_PLACE))) return null;
    await continueWithoutWallet(browser, owner);
    await declineStandingPopup(browser);
    const entry = browser.read(markGameEntryExpression(game));
    if (entry) return entry;
    if (browser.read(isShown(PLAY_LINK))) browser.run(["click", PLAY_LINK]);
    return null;
  };
  const entry = await readUntil(readEntry, Boolean, timeoutMs, { everyMs: POLL_MS, pause: owner.sleep });
  if (!entry) throw new Error(`Games offers no way into game ${game.gameId}`);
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

export const PLAY_LINK = linkSaying(wordAt("app.play"));
export const HOME_LINK = linkSaying(wordAt("launcherVictory.home"));

export const markGameEntryExpression = (game) => `JSON.stringify((() => {
  const namesGame = (link) => {
    const [, page, chainId, gameId] = link.pathname.split("/");
    try {
      return page === "g" && BigInt(chainId) === BigInt(${JSON.stringify(String(game.chainId))}) && Number(gameId) === ${Number(game.gameId)};
    } catch {
      return false;
    }
  };
  const link = [...document.querySelectorAll(${JSON.stringify(GAME_ENTRY)})].find(namesGame);
  if (!link) return null;
  document.querySelectorAll("${ENTRY_BUTTON}").forEach((element) => delete element.dataset.playtestEntry);
  link.dataset.playtestEntry = "";
  return { ...JSON.parse(window.__playtest.step("enter")), entry: link.getAttribute("aria-label") ?? link.textContent.trim() };
})())`;

const trustedPointerDownSince = (t) => `JSON.stringify(
  JSON.parse(window.__playtest.read(${t})).inputs.find((input) => input.type === "pointerdown" && input.trusted) ?? null,
)`;

async function waitUntil(owner, check, failure) {
  if (!(await readUntil(check, Boolean, PAGE_WAIT_MS, { pause: owner.sleep }))) throw new Error(failure);
}
