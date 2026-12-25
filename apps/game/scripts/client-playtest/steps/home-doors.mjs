import { inThePlace } from "../player-entry.mjs";
import { readUntil } from "../wait.mjs";

const LINK_WAIT_MS = 10_000;

const HOME_LINK = inThePlace('a[href="/"]');

export const follow = async (browser, link) => {
  const shown = `JSON.stringify(document.querySelector(${JSON.stringify(link)}) !== null)`;
  if (!(await readUntil(() => browser.read(shown), Boolean, LINK_WAIT_MS))) return false;
  browser.run(["click", link]);
  return true;
};

const isShown = (browser, link) =>
  browser.read(`JSON.stringify(document.querySelector(${JSON.stringify(link)}) !== null)`);

export const goHome = async (browser) => {
  if (browser.read("JSON.stringify(location.pathname)") === "/") return;
  if (isShown(browser, HOME_LINK)) browser.run(["click", HOME_LINK]);
  else browser.run(["back"]);
};

export const openFromHome = async (browser, door) => {
  await goHome(browser);
  return follow(browser, door);
};
