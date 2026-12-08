import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { HUD_LAYOUT_EXPRESSION, judgeHudLayout } from "./client-playtest/hud-layout.mjs";
import { openPageDevTools } from "./client-playtest/browser-session.mjs";
import { PAGE_AT_REST, settle, waitFor, WORLD_INTERACTIVE } from "./proof-wait.mjs";
import { runProof } from "./prove-run.mjs";
import { wordAt } from "./words-table.mjs";

const SCENARIOS = ["spire", "hud-crowded"];
const SIZES = [
  { name: "s22", width: 384, height: 832, scale: 2.8125, phone: true },
  { name: "s22-chrome", width: 384, height: 740, scale: 2.8125, phone: true },
  { name: "desktop", width: 1440, height: 900, scale: 1, phone: false },
];
const ENTRY_MS = 90_000;
const NOTICE_MS = 15_000;
const PASSING_NOTICES_GONE = `document.querySelector("[data-triumph-banner]") === null`;
const SKIP_PRESSES = 2;
const SKIP_TUTORIAL = wordAt("OPENING_WORDS.skipTutorial");

const pressSkipTutorial = `(() => {
  const skip = [...document.querySelectorAll("[data-tutorial-dock] button")]
    .find((button) => button.textContent.trim() === ${JSON.stringify(SKIP_TUTORIAL)});
  skip?.click();
  return Boolean(skip);
})()`;

const TOP_BAR = `(() => {
  const box = (node) => node?.getBoundingClientRect();
  const day = box(document.querySelector(".frontier-bar__day"));
  return [...document.querySelectorAll(".frontier-stock-chip")].map((chip) => {
    const value = chip.querySelector(".frontier-stock-chip__value");
    return {
      store: chip.dataset.store,
      text: chip.textContent.trim(),
      right: Math.round(box(chip).right),
      dayLeft: day ? Math.round(day.left) : null,
      clipped: value ? value.scrollWidth > value.clientWidth : false,
    };
  });
})()`;

const topBarChecks = (chips) => [
  { check: "the top bar draws its stores", ok: chips.length > 0, chips },
  {
    check: "every store stands whole before the day clock",
    ok: chips.every((chip) => chip.dayLeft !== null && chip.right <= chip.dayLeft && !chip.clipped),
    chips,
  },
];

const holdSize = (devTools, size) =>
  Promise.all([
    devTools.send("Emulation.setDeviceMetricsOverride", {
      width: size.width,
      height: size.height,
      deviceScaleFactor: size.scale,
      mobile: size.phone,
    }),
    devTools.send("Emulation.setTouchEmulationEnabled", { enabled: size.phone, maxTouchPoints: 5 }),
  ]);

const enterScenario = async (b, baseUrl, scenario) => {
  b.run("open", `${baseUrl}/lab/game?scenario=${scenario}`, "--ignore-https-errors");
  const entered = await waitFor(b, WORLD_INTERACTIVE, ENTRY_MS);
  for (let press = 0; entered && press < SKIP_PRESSES && b.evaluate(pressSkipTutorial); press += 1)
    await settle(b, PAGE_AT_REST, 10_000);
  return entered;
};

const proveStill = async (b, devTools, baseUrl, out, scenario, size) => {
  await holdSize(devTools, size);
  const record = { scenario, size: size.name, ready: false, presses: [], checks: [] };
  record.ready = await enterScenario(b, baseUrl, scenario);
  if (!record.ready) return record;
  await waitFor(b, PASSING_NOTICES_GONE, NOTICE_MS);
  await settle(b, PAGE_AT_REST, 15_000);
  const shot = join(out, `${scenario}-${size.name}.png`);
  const { data } = await devTools.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(shot, Buffer.from(data, "base64"));
  record.still = shot;
  const { status, reason } = judgeHudLayout(JSON.parse(b.evaluate(HUD_LAYOUT_EXPRESSION)));
  record.checks.push({ check: "the HUD's layout holds", ok: status === "completed", reason });
  if (size.phone) record.checks.push(...topBarChecks(b.evaluate(TOP_BAR)));
  return record;
};

const [baseUrl, outDir, only] = process.argv.slice(2);
if (!baseUrl || !outDir) {
  console.error("usage: prove:hud <base-url> <out-dir> [scenario,...]");
  process.exit(2);
}
const scenarios = only ? only.split(",") : SCENARIOS;

await runProof(
  { parent: resolve(outDir), name: "hud-stills", baseUrl, where: ({ scenario, size }) => ({ scenario, size }) },
  async (b, out, records) => {
    b.run("open", `${baseUrl}/lab`, "--ignore-https-errors");
    const devTools = await openPageDevTools({ run: (args) => b.run(...args) });
    try {
      for (const scenario of scenarios)
        for (const size of SIZES) records.push(await proveStill(b, devTools, baseUrl, out, scenario, size));
    } finally {
      devTools.close();
    }
  },
);
