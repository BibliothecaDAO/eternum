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
const port = arg("--port", "4431");
const out = resolve(arg("--out", `.context/motion-proof-${Date.now()}`));
const SCREENS = { desktop: [1600, 900], phone: [390, 844] };
const STILL_AT = { death: 0.9, default: 0.45 };

mkdirSync(out, { recursive: false });
const transcript = { subjects: [], checks: [], adapter: null };
const save = (ok, error) =>
  writeFileSync(join(out, "transcript.json"), JSON.stringify({ ok, error, ...transcript }, null, 2) + "\n");
const check = (condition, claim) => {
  transcript.checks.push({ claim, passed: Boolean(condition) });
  if (!condition) throw new Error(`Failed: ${claim}`);
};
const status = (browser) => browser.read("JSON.stringify(window.__motionLab?.status() ?? null)");
const waitFor = (browser, expression, timeout = 60000) =>
  browser.run(["wait", "--fn", expression, "--timeout", String(timeout)]);
const standingAs = (name) =>
  `document.querySelector('[data-debug-route="motion"]')?.dataset.ready === 'true' && [...document.querySelectorAll('[data-debug-route="motion"] [aria-pressed="true"]')].some((b) => b.textContent === ${JSON.stringify(name)})`;
const subjectButtons = (browser, section) =>
  browser.read(
    `JSON.stringify([...document.querySelectorAll('[aria-label=${JSON.stringify(section)}] button')].map((b) => b.textContent))`,
  );

function press(browser, label) {
  waitFor(
    browser,
    `[...document.querySelectorAll('[data-debug-route="motion"] button')].some((b) => b.textContent === ${JSON.stringify(label)})`,
    10000,
  );
  browser.click(label);
}

function openPage(browser, urlBase, screen) {
  const [width, height] = SCREENS[screen];
  browser.run(["set", "viewport", String(width), String(height)]);
  browser.run(["open", `${urlBase}/lab/motion`]);
  waitFor(browser, "Boolean(window.__motionLab?.status())", 120000);
}

function proveSubject(browser, name, screen) {
  press(browser, name);
  waitFor(browser, standingAs(name));
  const stood = status(browser);
  check(
    stood.clips.length > 0,
    `${name} stands with its animations listed (${stood.clips.map((clip) => clip.name).join(", ")})`,
  );
  const record = { name, screen, subject: stood.subject, clips: [] };
  for (const clip of stood.clips) {
    press(browser, `${clip.name} · ${clip.seconds.toFixed(1)} s`);
    const at = (STILL_AT[clip.name] ?? STILL_AT.default) * clip.seconds;
    browser.run(["wait", String(Math.round(at * 1000))]);
    const playing = status(browser);
    const file = `${screen}-${stood.subject}-${clip.name}.png`;
    browser.screenshot(join(out, file));
    check(playing.clip === clip.name, `${name} plays ${clip.name} when it is picked`);
    check(playing.drawCalls > 0 && playing.triangles > 0, `${name} ${clip.name} is drawn (${playing.drawCalls} draws)`);
    record.clips.push({ ...clip, file, plays: playing.plays });
  }
  if (stood.clips.some((clip) => !clip.loops)) {
    const oneShot = stood.clips.find((clip) => !clip.loops);
    press(browser, `${oneShot.name} · ${oneShot.seconds.toFixed(1)} s`);
    browser.run(["wait", String(Math.round((oneShot.seconds * 2 + 2) * 1000))]);
    check(status(browser).plays >= 2, `${name} replays ${oneShot.name} after it ends`);
  }
  transcript.subjects.push(record);
}

try {
  await withDevClient({ base, port, out }, async (urlBase) => {
    const profile = mkdtempSync(join(tmpdir(), "motion-proof-"));
    const browser = createBrowserSession(`motion-${Date.now().toString(36)}`, { profile, headed: false });
    try {
      openPage(browser, urlBase, "desktop");
      transcript.adapter = browser.read(
        "(async()=>{const a=await navigator.gpu?.requestAdapter();return JSON.stringify(a?{vendor:a.info.vendor,architecture:a.info.architecture,isFallbackAdapter:a.info.isFallbackAdapter}:null)})()",
      );
      check(transcript.adapter && !transcript.adapter.isFallbackAdapter, "the lab renders on a hardware GPU");
      const subjects = [...subjectButtons(browser, "Troops"), ...subjectButtons(browser, "Beasts")];
      check(subjects.length > 0, `the page lists ${subjects.length} rigged subjects: ${subjects.join(", ")}`);
      for (const name of subjects) proveSubject(browser, name, "desktop");
      openPage(browser, urlBase, "phone");
      browser.screenshot(join(out, "phone-page.png"));
      const errors = browser.run(["errors"]);
      const consoleErrors = browser
        .run(["console"])
        .split("\n")
        .filter((line) => line.startsWith("[error]"));
      transcript.errors = { errors, console: consoleErrors };
      check(!errors.trim(), "the page logged no errors");
      check(consoleErrors.length === 0, "the console logged no errors");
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
