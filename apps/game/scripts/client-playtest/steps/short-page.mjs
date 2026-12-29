import { completed, failed } from "../evidence.mjs";
import { VIEWPORT } from "../browser-session.mjs";
import { DESKTOP_MIN_WIDTH } from "../hud-layout.mjs";
import { linkSaying, NAMEPLATE, PLAY_LINK } from "../player-entry.mjs";
import { wordAt } from "../../words-table.mjs";
import { readUntil, readUntilStill } from "../wait.mjs";
import { follow, goHome } from "./home-doors.mjs";

const SHORT_PAGE = { width: 360, height: 590 };
const LEAST_IN_SIGHT = 80;
const PLACE_WAIT_MS = 15_000;
const doorOf = (place) => linkSaying(wordAt(`placeBar.${place}`));
const PLACES = [
  { name: "home", door: null, showsItsLand: true },
  { name: "games", landsOn: "gate", door: PLAY_LINK, showsItsLand: true },
  { name: "season", door: doorOf("season"), showsItsLand: true },
  { name: "shop", door: doorOf("shop"), showsItsLand: false },
  { name: "skins", door: doorOf("skins"), showsItsLand: true },
  { name: "hall", door: NAMEPLATE, showsItsLand: false },
  { name: "chat", landsOn: "home", opensWindow: true, door: doorOf("chat"), showsItsLand: false },
];

const CLOSE_WINDOW = `[role="dialog"] button[aria-label="${wordAt("close")}"]`;

const PAGE = `JSON.stringify((() => {
  const opened = [...document.querySelectorAll('[role="dialog"]')].at(-1);
  const page = opened ?? document;
  const controls = [...page.querySelectorAll('a[href], button:not([disabled]), input, [role="tab"]')];
  const inView = (control) => {
    const at = control.getBoundingClientRect();
    const seen = { top: Math.max(0, at.top), bottom: Math.min(innerHeight, at.bottom), left: Math.max(0, at.left), right: Math.min(innerWidth, at.right) };
    for (let holder = control.parentElement; holder; holder = holder.parentElement) {
      const { overflowX, overflowY } = getComputedStyle(holder);
      const edge = holder.getBoundingClientRect();
      if (overflowX !== "visible") {
        seen.left = Math.max(seen.left, edge.left);
        seen.right = Math.min(seen.right, edge.right);
      }
      if (overflowY !== "visible") {
        seen.top = Math.max(seen.top, edge.top);
        seen.bottom = Math.min(seen.bottom, edge.bottom);
      }
    }
    return seen.right - seen.left > 6 && seen.bottom - seen.top > 6 ? seen : null;
  };
  const covered = controls.flatMap((control) => {
    const seen = inView(control);
    if (!seen) return [];
    const hit = document.elementFromPoint((seen.left + seen.right) / 2, (seen.top + seen.bottom) / 2);
    return hit === control || control.contains(hit) ? [] : [control.getAttribute("aria-label") || control.textContent.trim()];
  });
  const drawn = [...document.querySelectorAll('[data-launcher] *, a[href], button, section, [role="tablist"]')]
    .map((each) => each.getBoundingClientRect())
    .filter(({ width, height }) => width > 0 && height > 0 && height < innerHeight * 0.95);
  let clear = 0;
  let from = 0;
  for (let y = 0; y <= innerHeight; y += 2) {
    if (y < innerHeight && !drawn.some((at) => at.top <= y && at.bottom > y)) continue;
    clear = Math.max(clear, y - from);
    from = y + 2;
  }
  return { size: [innerWidth, innerHeight], landed: document.documentElement.dataset.landed ?? null, inWindow: opened !== undefined, controls: controls.length, covered, clear };
})())`;

const hasArrived = (page, { name, landsOn = name, opensWindow = false }) =>
  page?.landed === landsOn &&
  page.inWindow === opensWindow &&
  page.size.join("x") === `${SHORT_PAGE.width}x${SHORT_PAGE.height}`;

async function visit(browser, place) {
  const landed = await goHome(browser);
  if (landed && place.door !== null) await follow(browser, place.door);
  await readUntil(
    () => browser.read(PAGE),
    (page) => hasArrived(page, place),
    PLACE_WAIT_MS,
  );
  const page = await readUntilStill(() => browser.read(PAGE), PLACE_WAIT_MS);
  return { name: place.name, showsItsLand: place.showsItsLand, arrived: hasArrived(page, place), ...page };
}

async function closeWindow(browser) {
  await follow(browser, CLOSE_WINDOW);
  const page = await readUntil(
    () => browser.read(PAGE),
    (shown) => shown?.inWindow === false,
    PLACE_WAIT_MS,
  );
  return page?.inWindow === false;
}

async function visitEachPlace({ browser, extraScreenshot }) {
  if (VIEWPORT.width >= DESKTOP_MIN_WIDTH) return { visits: [] };
  const own = { ...VIEWPORT };
  const resize = ({ width, height }) => browser.run(["set", "viewport", String(width), String(height)]);
  const visits = [];
  try {
    resize(SHORT_PAGE);
    for (const place of PLACES) {
      const seen = await visit(browser, place);
      extraScreenshot(`short-${place.name}`);
      visits.push({ ...seen, left: seen.inWindow ? await closeWindow(browser) : true });
    }
  } finally {
    resize(own);
  }
  return { visits };
}

const visitFault = ({ name, arrived, left, showsItsLand, controls, covered, clear }) => {
  if (!arrived) return `${name}: never reached`;
  if (!controls) return `${name}: nothing drawn`;
  if (!left) return `${name}: its window does not close`;
  if (covered.length > 0) return `${name}: ${covered.join(", ")} stand covered`;
  if (showsItsLand && clear < LEAST_IN_SIGHT) return `${name}: its panels leave its land ${clear} px`;
  return null;
};

export const shortPageStep = {
  name: "short-page",
  play: visitEachPlace,
  watchMs: 0,
  verify({ played }) {
    const faults = played.visits.map(visitFault).filter(Boolean);
    return faults.length > 0 ? failed(faults.join("; "), played) : completed(played);
  },
};
