import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { createBrowserSession } from "./client-playtest/browser-session.mjs";
import { withDevClient } from "./lib/dev-client.mjs";

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? fallback : process.argv[index + 1];
};
const base = arg("--base-url", null);
const port = arg("--port", "4439");
const out = resolve(arg("--out", `.context/share-cards-proof-${Date.now()}`));

mkdirSync(out, { recursive: false });
const transcript = { cards: [], checks: [] };
const save = (ok, error) =>
  writeFileSync(join(out, "transcript.json"), JSON.stringify({ ok, error, ...transcript }, null, 2) + "\n");
const check = (condition, claim) => {
  transcript.checks.push({ claim, passed: Boolean(condition) });
  if (!condition) throw new Error(`Failed: ${claim}`);
};

try {
  await withDevClient({ base, port, out }, async (urlBase) => {
    const profile = mkdtempSync(join(tmpdir(), "share-cards-proof-"));
    const browser = createBrowserSession(`share-cards-${Date.now().toString(36)}`, { profile, headed: false });
    try {
      browser.run(["set", "viewport", "1400", "900"]);
      browser.run(["open", `${urlBase}/lab/app/home/share/cards`]);
      browser.run(["wait", "--fn", "Boolean(window.__shareCardFaults)", "--timeout", "120000"]);
      browser.read("document.fonts.ready.then(() => true)");
      const cards = browser.read("window.__shareCardFaults().then((cards) => JSON.stringify(cards))");
      check(cards.length > 0, `the lab lays out ${cards.length} share cards`);
      for (const { card, faults } of cards) {
        transcript.cards.push({ card, faults });
        check(
          faults.length === 0,
          `${card}: no text spills out of its box or is drawn over other text in its image, its type measured wider`,
        );
      }
      browser.screenshot(join(out, "share-cards.png"));
      const errors = browser.run(["errors"]);
      check(!errors.trim(), "the page logged no errors");
    } finally {
      browser.close();
      rmSync(profile, { recursive: true, force: true });
    }
  });
  save(true);
  console.log(JSON.stringify({ ok: true, out, checks: transcript.checks.length }));
} catch (error) {
  save(false, String(error));
  console.error(error);
  process.exitCode = 1;
}
