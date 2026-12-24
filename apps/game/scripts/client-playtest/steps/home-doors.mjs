import { inThePlace } from "../player-entry.mjs";
import { readUntil } from "../wait.mjs";

const LINK_WAIT_MS = 10_000;

export const HOME_LINK = inThePlace('a[href="/"]');

export const follow = async (browser, link) => {
  const shown = `JSON.stringify(document.querySelector(${JSON.stringify(link)}) !== null)`;
  if (!(await readUntil(() => browser.read(shown), Boolean, LINK_WAIT_MS))) return false;
  browser.run(["click", link]);
  return true;
};

export const openFromHome = async (browser, door) => {
  if (browser.read("JSON.stringify(location.pathname)") !== "/") await follow(browser, HOME_LINK);
  return follow(browser, door);
};
