import { completed, failed } from "../evidence.mjs";
import { VIEWPORT } from "../browser-session.mjs";
import { DESKTOP_MIN_WIDTH } from "../hud-layout.mjs";
import { HOME_LINK, linkSaying } from "../player-entry.mjs";
import { wordAt } from "../../words-table.mjs";
import { readUntil, readUntilStill } from "../wait.mjs";
import { goHome, openFromHome } from "./home-doors.mjs";

const SHELF_WAIT_MS = 15_000;
const BAR_GAP = 12;
const FADED = 18;
const TO_THE_END = 4_000;
const PHONES = [
  { width: 360, height: 590 },
  { width: 360, height: 646 },
  { width: 384, height: 740 },
  { width: 390, height: 844 },
];
const SHOP_DOOR = linkSaying(wordAt("placeBar.shop"));

const SHELF = `JSON.stringify((() => {
  const page = document.querySelector("[data-shop-page]");
  const cards = [...document.querySelectorAll("[data-shop-page] [data-row]")].filter((line) => line.querySelector("[data-ware]"));
  const middle = document.querySelector(${JSON.stringify(HOME_LINK)});
  if (cards.length === 0 || !middle) return null;
  let list = cards[0].parentElement;
  while (list && getComputedStyle(list).overflowY !== "clip") list = list.parentElement;
  if (!list) return null;
  const shelf = list.getBoundingClientRect();
  const first = cards[0].getBoundingClientRect().top;
  const row = cards.filter((card) => Math.abs(card.getBoundingClientRect().top - first) < 1);
  const prices = row.map((card) => [...card.querySelectorAll("span")].find((said) => /^\\$\\d/.test(said.textContent)));
  return {
    size: [innerWidth, innerHeight],
    middle: [Math.round(shelf.left + shelf.width / 2), Math.round(shelf.top + shelf.height / 2)],
    foot: Math.round(shelf.bottom),
    counterFoot: Math.round(page.getBoundingClientRect().bottom),
    end: Math.round(list.firstElementChild.lastElementChild.getBoundingClientRect().bottom),
    bar: Math.round(middle.getBoundingClientRect().top),
    crest: Math.round(middle.closest('[role="navigation"]').getBoundingClientRect().top),
    prices: prices.map((price) => (price ? Math.round(price.getBoundingClientRect().bottom) : null)),
  };
})())`;

const resize = (browser, { width, height }) => browser.run(["set", "viewport", String(width), String(height)]);

const turnTheWheel = (browser, { middle: [x, y] }, distance) =>
  browser.run(["batch", `mouse move ${x} ${y}`, `mouse wheel ${distance}`]);

async function readTheShelves({ browser, extraScreenshot }) {
  const own = { ...VIEWPORT };
  const sizes = own.width < DESKTOP_MIN_WIDTH ? PHONES : [own];
  if (!(await openFromHome(browser, SHOP_DOOR))) return { missing: "Home shows no way to the Shop" };
  const shelves = [];
  try {
    for (const size of sizes) {
      const asked = `${size.width}x${size.height}`;
      resize(browser, size);
      await readUntil(
        () => browser.read(SHELF),
        (shelf) => shelf?.size.join("x") === asked,
        SHELF_WAIT_MS,
      );
      shelves.push({
        asked,
        ...(await readUntilStill(() => browser.read(SHELF), SHELF_WAIT_MS)),
      });
      extraScreenshot(`shelf-${asked}`);
      if (!shelves.at(-1).middle) continue;
      turnTheWheel(browser, shelves.at(-1), TO_THE_END);
      await readUntil(
        () => browser.read(SHELF),
        (shelf) => shelf?.end <= shelf?.foot,
        SHELF_WAIT_MS,
      );
      shelves.at(-1).atTheEnd = await readUntilStill(() => browser.read(SHELF), SHELF_WAIT_MS);
      extraScreenshot(`shelf-${asked}-end`);
      turnTheWheel(browser, shelves.at(-1), -TO_THE_END);
    }
  } finally {
    resize(browser, own);
  }
  await goHome(browser);
  return { shelves };
}

const shelfFault = ({ asked, size, foot, counterFoot, end, bar, prices, atTheEnd }) => {
  if (foot === undefined) return `${asked}: no shelf of packs`;
  if (size.join("x") !== asked) return `${asked}: the page still stands at ${size.join("x")}`;
  if (prices.length === 0 || prices.includes(null)) return `${asked}: a pack of the first row shows no price`;
  if (Math.max(...prices) > foot - FADED)
    return `${asked}: the first row's prices are out of sight at the shelf's foot`;
  if (counterFoot > bar) return `${asked}: the counter runs under the bar`;
  if (end > foot && bar - counterFoot > BAR_GAP)
    return `${asked}: ${bar - counterFoot} px stand empty under a shelf that has more`;
  if (!(atTheEnd?.end <= atTheEnd?.crest)) return `${asked}: the crest covers the last row at the shelf's end`;
  return null;
};

export const shopShelfStep = {
  name: "shop-shelf",
  play: readTheShelves,
  watchMs: 0,
  verify({ played }) {
    if (played.missing) return failed(played.missing, played);
    const faults = played.shelves.map(shelfFault).filter(Boolean);
    return faults.length > 0 ? failed(faults.join("; "), played) : completed(played);
  },
};
