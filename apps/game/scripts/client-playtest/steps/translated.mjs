import { completed, failed } from "../evidence.mjs";
import { asDrawn, pressingTranslatedNames, readTranslatedPage, translateThePage } from "../page-translation.mjs";
import { wordAt } from "../../words-table.mjs";
import { readUntil } from "../wait.mjs";
import { ACTION_STEPS } from "./actions.mjs";
import {
  HUD_WORDS,
  SHEET_WAIT_MS,
  goTo,
  hudPartsAtRest,
  hudWithANewPart,
  inScene,
  openPlace,
  openTheArmyPanel,
  openTheBuildSheet,
  opensAPartBeyond,
} from "./shared.mjs";

const BUILD_CARDS = `JSON.stringify([...document.querySelectorAll("[data-build-card]")].map((card) => {
  const { left, top, width, height } = card.getBoundingClientRect();
  return {
    name: card.dataset.buildCard,
    offset: [left + width / 2 - innerWidth / 2, top + height / 2 - innerHeight / 2],
  };
}))`;

const SHOWN_TIP = `JSON.stringify((() => {
  const owner = document.querySelector("[data-tip-shown]");
  return {
    card: owner?.dataset.buildCard ?? null,
    line: owner?.querySelector(':scope > :last-child > [role="tooltip"]')?.textContent ?? null,
  };
})())`;

const PANELS = [
  ["feed", (browser) => openPlace(browser, HUD_WORDS.feed)],
  ["research", (browser) => openPlace(browser, HUD_WORDS.research)],
  ["season", (browser) => openPlace(browser, HUD_WORDS.season)],
  ["today", (browser) => browser.click(HUD_WORDS.today)],
  ["shop", (browser) => openPlace(browser, wordAt("shop.title"))],
  ["army", openTheArmyPanel],
];

const readsAsDrawn = ({ played }) => {
  const { crashed, translated, stale } = played.page;
  if (crashed) return failed("the translated page crashed", played);
  if (translated === 0) return failed("the page is not translated", played);
  return stale.length === 0 ? completed(played) : failed("a translated page shows text the game has changed", played);
};

const readOnTheTranslatedPage = (step) => ({
  ...step,
  play: async (context) => {
    const did = await step.play({ ...context, browser: pressingTranslatedNames(context.browser) });
    return { ...did, page: await readTranslatedPage(context.browser) };
  },
  verify: (context) => {
    const read = readsAsDrawn(context);
    return read.status === "completed" ? step.verify(context) : read;
  },
});

const onTheTranslatedPage = (name, play, reached) =>
  readOnTheTranslatedPage({
    name,
    watchMs: 0,
    play,
    verify: ({ played }) => (reached(played) ? completed(played) : failed(`${name} did not play`, played)),
  });

const actionOnTheTranslatedPage = (name) => readOnTheTranslatedPage(ACTION_STEPS.find((step) => step.name === name));

const openPanel = ([name, open]) =>
  onTheTranslatedPage(
    name,
    async ({ browser, extraScreenshot }) => {
      browser.press("Escape");
      const before = await hudPartsAtRest(browser);
      await open(browser);
      const opened = opensAPartBeyond(before)(await hudWithANewPart(browser, before));
      extraScreenshot("open");
      return { opened };
    },
    ({ opened }) => opened,
  );

async function hoverEveryBuildCard({ browser, extraScreenshot }) {
  const { tapped, plot } = await openTheBuildSheet(browser);
  const cards = browser.read(BUILD_CARDS);
  if (cards.length > 0) browser.hover(cards.at(-1).offset);
  const tips = [];
  for (const { name, offset } of cards) {
    browser.hover(offset);
    const shown = await readUntil(
      () => browser.read(SHOWN_TIP),
      ({ card }) => card === name,
      SHEET_WAIT_MS,
    );
    tips.push({ name, card: shown.card, line: asDrawn(shown.line) });
  }
  extraScreenshot("last-tip");
  return { tapped, plot, tips };
}

const everyTipIsItsCards = ({ tips }) =>
  tips.length > 0 && tips.every(({ name, card, line }) => card === name && line?.startsWith(`${name}: `));

export const TRANSLATED_PAGE_STEPS = [
  { name: "enter-on-map", watchMs: 3_000, verify: inScene("map") },
  onTheTranslatedPage(
    "translate",
    ({ devTools }) => translateThePage(devTools),
    () => true,
  ),
  ...PANELS.map(openPanel),
  readOnTheTranslatedPage({ name: "open-realm", play: goTo("Realm", "hex"), watchMs: 3_000, verify: inScene("hex") }),
  actionOnTheTranslatedPage("level-up"),
  onTheTranslatedPage("hover-build-cards", hoverEveryBuildCard, everyTipIsItsCards),
  actionOnTheTranslatedPage("build"),
];
