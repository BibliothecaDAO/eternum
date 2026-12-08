import { completed, failed } from "./evidence.mjs";
import { readUntil } from "./wait.mjs";
import { balanceChange } from "./lab-answers.mjs";
import { wordAt, wordTemplateAt } from "../words-table.mjs";

const PRODUCTION = `[role="dialog"][aria-label="${wordAt("PRODUCTION")}"]`;
const MANUAL_PRODUCTION = wordAt("PRODUCTION_WORDS.manual");
const KNIGHT_AMOUNT = `${PRODUCTION} input[aria-label^="${wordTemplateAt("PRODUCTION_WORDS.amountOf", ["Knight"])}"]`;
const TRANSFER = `[role="dialog"][aria-label="${wordAt("TRANSFER")}"]`;

/** The existing production and delivery windows, driven through their controls and checked against their recorded commands and replies. */
export const ECONOMY_STEPS = [
  {
    name: "produce-knights",
    watchMs: 0,
    play: async ({ browser, owner }) => {
      browser.click(wordAt("PRODUCTION"));
      await until(owner, () => browser.read(`Boolean(document.querySelector('${PRODUCTION}'))`));
      if (
        browser.read(
          `Boolean([...document.querySelectorAll('${PRODUCTION} [role="tab"]')].find(tab => tab.textContent.includes('${MANUAL_PRODUCTION}')))`,
        )
      )
        browser.run(["find", "role", "tab", "click", "--name", MANUAL_PRODUCTION]);
      await clickButton(browser, owner, `${PRODUCTION} button.ui-row__choose`, "Knight");
      await until(owner, () => browser.read(`Boolean(document.querySelector('${KNIGHT_AMOUNT}'))`));
      browser.run(["fill", KNIGHT_AMOUNT, "30"]);
      const preview = textOf(browser, PRODUCTION);
      await clickButton(browser, owner, `${PRODUCTION} button`, wordAt("PRODUCTION_WORDS.start"));
      const sent = await until(owner, () => command(browser, "BurnResourceForResourceProduction"));
      return { preview, sent, shown: textOf(browser, PRODUCTION) };
    },
    verify: ({ played }) => {
      const payload = played.sent?.command.span.map(String);
      const production = fact(played.sent, "ResourceProduction");
      return payload?.slice(1).join(",") === "7,1,26,1,3" &&
        production?.output_amount_left === "30000000000" &&
        balanceChange(played.sent, 35) === -6_000_000_000n &&
        /30/.test(played.preview) &&
        /Wheat/.test(played.preview) &&
        /Start production/i.test(played.shown)
        ? completed({ cycles: 3, output: 30, wheatSpent: 6 })
        : failed("production must submit three cycles, queue thirty knights and spend six wheat", played);
    },
  },
  {
    name: "send-wheat-and-read-arrival",
    watchMs: 0,
    play: async ({ browser, owner }) => {
      browser.run(["click", `${PRODUCTION} button[aria-label="Close"]`]);
      browser.click(wordAt("TRANSFER"));
      await until(owner, () =>
        browser.read(
          `Boolean(document.querySelector('${TRANSFER} section[aria-label="Send to"] [role="tabpanel"] button'))`,
        ),
      );
      browser.run(["click", `${TRANSFER} section[aria-label="Send to"] [role="tabpanel"] button`]);
      browser.run(["fill", `${TRANSFER} input[aria-label="Wheat: total to send"]`, "50"]);
      const preview = textOf(browser, TRANSFER);
      await clickButton(browser, owner, `${TRANSFER} button`, "Send 1 good");
      const sent = await until(owner, () => command(browser, "SendResources"));
      browser.run(["find", "role", "tab", "click", "--name", wordAt("TRANSFER_WINDOW_WORDS.arrivals")]);
      const arrivalText = await until(owner, () => {
        const text = textOf(browser, `${TRANSFER} [role="tabpanel"][aria-label="arrivals"]`);
        return /50/.test(text) ? text : null;
      });
      browser.run(["hover", `${TRANSFER} [role="tabpanel"][aria-label="arrivals"] [data-tip="Wheat"]`]);
      const resourceName = await until(owner, () => {
        const text = textOf(browser, '[role="tooltip"]');
        return /Wheat/.test(text) ? text : null;
      });
      return { preview, sent, shown: `${arrivalText} ${resourceName}` };
    },
    verify: ({ played }) => {
      const payload = played.sent?.command.span.map(String);
      const arrival = fact(played.sent, "ResourceArrival");
      return payload?.slice(1).join(",") === "7,8,1,35,50000000000" &&
        String(arrival?.entity_id) === "8" &&
        arrival?.resources[0]?.amount === "50000000000" &&
        balanceChange(played.sent, 35) === -50_000_000_000n &&
        /50/.test(played.shown) &&
        /Wheat/.test(played.shown)
        ? completed({ from: 7, to: 8, wheat: 50, arrival })
        : failed("transfer must spend fifty wheat and show its delivery to the second realm", played);
    },
  },
];

const facts = (sent, model) => sent?.answered?.filter((row) => row.model === model).map((row) => row.value) ?? [];
const fact = (sent, model) => facts(sent, model)[0];
const command = (browser, kind) =>
  browser.read(`window.__labChain?.sent.find(row => row.command.kind === ${JSON.stringify(kind)}) ?? null`);
const textOf = (browser, selector) =>
  browser.read(
    `JSON.stringify((() => { const element = document.querySelector(${JSON.stringify(selector)}); return element ? [element.innerText, ...[...element.querySelectorAll('img[alt]')].map(image => image.alt)].join(' ') : ''; })())`,
  );

async function clickButton(browser, owner, selector, words) {
  const at = await until(owner, () =>
    browser.read(`(() => {
    const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find(element =>
      !element.disabled && element.textContent.trim().toLowerCase().startsWith(${JSON.stringify(words.toLowerCase())}) &&
      element.getBoundingClientRect().height > 0);
    const rect = button?.getBoundingClientRect();
    return rect ? { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) } : null;
  })()`),
  );
  browser.run(["batch", `mouse move ${at.x} ${at.y}`, "mouse down", "mouse up"]);
}

async function until(owner, read) {
  const value = await readUntil(read, Boolean, 30_000, { pause: owner.sleep });
  if (!value) throw new Error("The economy interaction did not reach its visible result within thirty seconds");
  return value;
}
