import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { wordAt } from "../words-table.mjs";
import { CONTROL_ROLES } from "./steps/shared.mjs";
import { readUntil } from "./wait.mjs";

const SIMULATOR = createRequire(import.meta.url).resolve("translation-resilience/simulator");
const SETTLE_MS = 2_000;
const CRASH_TITLE = wordAt("errorScreen.failedTitle");
const TRANSLATED = " [fr]";

export const asDrawn = (text) => text?.replaceAll(TRANSLATED, "") ?? null;

const START_TRANSLATOR = `((module) => {
${readFileSync(SIMULATOR, "utf8")}
  const inOtherWords = (text) => (text.trim() ? text + ${JSON.stringify(TRANSLATED)} : text);
  module.exports.startTranslateObserver(document.body, inOtherWords);
  module.exports.translateSubtree(document.body, inOtherWords);
})({ exports: {} })`;

const PAGE_TEXT = `JSON.stringify((() => {
  const stale = [];
  const shownIn = (element) =>
    [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE || node.nodeName === "FONT")
      .map((node) => node.textContent)
      .join("")
      .replaceAll(${JSON.stringify(TRANSLATED)}, "");
  const judge = ({ element, parts }) => {
    const drawn = parts.join("");
    const shown = shownIn(element);
    if (parts.length > 0 && shown !== drawn) stale.push({ drawn, shown });
  };
  const visit = (fiber, host) => {
    if (typeof fiber.memoizedProps === "string") {
      host?.parts.push(fiber.memoizedProps);
      return;
    }
    const element = fiber.stateNode;
    const within = element instanceof Element ? { element, parts: [] } : element?.containerInfo ? null : host;
    const only = within !== host && within ? fiber.memoizedProps?.children : undefined;
    if (typeof only === "string" || typeof only === "number") within.parts.push(String(only));
    else for (let child = fiber.child; child; child = child.sibling) visit(child, within);
    if (within !== host && within) judge(within);
  };
  for (const element of document.querySelectorAll("*")) {
    const container = Object.keys(element).find((key) => key.startsWith("__reactContainer$"));
    if (container && element[container]) visit(element[container].stateNode.current, null);
  }
  return {
    crashed: document.body.innerText.includes(${JSON.stringify(CRASH_TITLE)}),
    translated: document.querySelectorAll("font").length,
    stale,
  };
})())`;

export async function translateThePage(devTools) {
  const { frameTree } = await devTools.send("Page.getFrameTree");
  const { executionContextId: contextId } = await devTools.send("Page.createIsolatedWorld", {
    frameId: frameTree.frame.id,
    worldName: "page-translator",
  });
  const { exceptionDetails } = await devTools.send("Runtime.evaluate", { contextId, expression: START_TRANSLATOR });
  if (exceptionDetails) throw new Error(`The page was not translated: ${exceptionDetails.exception?.description}`);
}

export function pressingTranslatedNames(browser) {
  const nameShown = (role, name) =>
    browser.read(
      `JSON.stringify([...document.querySelectorAll(${JSON.stringify(CONTROL_ROLES[role])})].some((control) => control.getAttribute("aria-label") === ${JSON.stringify(name)}))`,
    )
      ? name
      : `${name}${TRANSLATED}`;
  return {
    ...browser,
    click: (name) => browser.click(nameShown("button", name)),
    clickTab: (name) => browser.clickTab(nameShown("tab", name)),
  };
}

export const readTranslatedPage = (browser) =>
  readUntil(
    () => browser.read(PAGE_TEXT),
    ({ stale }) => stale.length === 0,
    SETTLE_MS,
  );
