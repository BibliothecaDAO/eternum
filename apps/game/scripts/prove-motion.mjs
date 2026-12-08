import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { createBrowserSession } from "./client-playtest/browser-session.mjs";
import { watchFor } from "./client-playtest/wait.mjs";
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
const FIGHT_SECONDS = 2;
const FIGHT_SIDES = ["attacker", "defender"];
const FIGHT_EXPECTED = {
  draw: { strikes: ["attacker", "defender"], falls: [] },
  clean: { strikes: ["attacker"], falls: ["defender"] },
  answered: { strikes: ["attacker", "defender"], falls: ["defender"] },
  repelled: { strikes: ["attacker", "defender"], falls: ["attacker"] },
  "repelled-unanswered": { strikes: ["defender"], falls: ["attacker"] },
  both: { strikes: ["attacker", "defender"], falls: ["attacker", "defender"] },
};
const FIGHT_READY = `document.querySelector('[data-debug-route="motion"]')?.dataset.ready === 'true' && (window.__motionLab?.status()?.fight?.plays ?? 0) >= 1`;

mkdirSync(out, { recursive: false });
const transcript = { subjects: [], phoneStills: [], fights: [], checks: [], adapter: null };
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

async function proveSubject(browser, name, screen) {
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
    const file = `${screen}-${stood.subject}-${clip.name}.png`;
    await stillAtItsMoment(browser, clip, file);
    const playing = status(browser);
    check(playing.clip === clip.name, `${name} plays ${clip.name} when it is picked`);
    check(playing.drawCalls > 0 && playing.triangles > 0, `${name} ${clip.name} is drawn (${playing.drawCalls} draws)`);
    record.clips.push({ ...clip, file, plays: playing.plays });
  }
  if (stood.clips.some((clip) => !clip.loops)) {
    const oneShot = stood.clips.find((clip) => !clip.loops);
    press(browser, `${oneShot.name} · ${oneShot.seconds.toFixed(1)} s`);
    browser.run(
      [
        "wait",
        "--fn",
        "(window.__motionLab?.status()?.plays ?? 0) >= 2",
        "--timeout",
        String(Math.round((oneShot.seconds * 2 + 2) * 1000)),
      ],
      { allowFailure: true },
    );
    check(status(browser).plays >= 2, `${name} replays ${oneShot.name} after it ends`);
  }
  transcript.subjects.push(record);
}

async function stillOnPhone(browser, name) {
  press(browser, name);
  waitFor(browser, standingAs(name));
  const { subject, clip, clips } = status(browser);
  const file = `phone-${subject}.png`;
  await stillAtItsMoment(browser, clips.find((played) => played.name === clip) ?? clips[0], file);
  transcript.phoneStills.push({ name, subject, file });
}

async function stillAtItsMoment(browser, clip, file) {
  await watchFor(Math.round((STILL_AT[clip.name] ?? STILL_AT.default) * clip.seconds * 1000));
  browser.screenshot(join(out, file));
}

function proveFight(browser, label) {
  waitFor(browser, FIGHT_READY);
  const { fight } = status(browser);
  const expected = FIGHT_EXPECTED[fight.key.split("/")[2]];
  const striking = FIGHT_SIDES.filter((side) => fight.plan[side].strike);
  const falling = FIGHT_SIDES.filter((side) => fight.plan[side].fall);
  check(striking.join() === expected.strikes.join(), `${label}: ${expected.strikes.join(" and ")} strike`);
  check(falling.join() === expected.falls.join(), `${label}: ${expected.falls.join(" and ") || "nobody"} falls`);
  check(fight.plan.endsAt <= FIGHT_SECONDS + 1e-6, `${label} is over within ${FIGHT_SECONDS} s`);
  const firstBlow = Math.min(...FIGHT_SIDES.map((side) => fight.plan[side].strike?.blowLandsAt ?? Infinity));
  waitFor(browser, `(window.__motionLab?.status()?.fight?.seconds ?? 0) >= ${firstBlow}`, 10000);
  const file = `fight-${fight.key.replaceAll("/", "-")}.png`;
  browser.screenshot(join(out, file));
  transcript.fights.push({ label, key: fight.key, plan: fight.plan, file });
  return fight;
}

function proveFights(browser, urlBase) {
  press(browser, "Fight");
  for (const outcome of subjectButtons(browser, "Outcome")) {
    press(browser, outcome);
    proveFight(browser, `Knight against Knight, ${outcome}`);
  }
  browser.run(["open", `${urlBase}/lab/motion?fight=draw&attacker=knight&defender=archer`]);
  const ranged = proveFight(browser, "Knight against Archer, draw");
  check(
    ranged.plan.defender.strike.at === 0 && ranged.plan.attacker.strike.at > 0,
    "a ranged defender fires first at a melee attacker, which answers after it",
  );
  browser.run(["open", `${urlBase}/lab/motion?fight=answered&attacker=knight&defender=troll`]);
  proveFight(browser, "Knight against Orc, the beast strikes back then dies");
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
      for (const name of subjects) await proveSubject(browser, name, "desktop");
      proveFights(browser, urlBase);
      openPage(browser, urlBase, "phone");
      browser.screenshot(join(out, "phone-page.png"));
      for (const name of subjectButtons(browser, "Beasts")) await stillOnPhone(browser, name);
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
