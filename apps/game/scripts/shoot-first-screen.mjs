import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { url: { type: "string" }, chrome: { type: "string" }, playwright: { type: "string" } },
});
const { chromium } = createRequire(import.meta.url)(values.playwright);

const PIXELS = 1.4;
const SETTLED_FRAMES = 90;
const PLACE_MS = 25_000;
const SHOTS = {
  desktop: { width: 1980, height: 900 },
  tablet: { width: 1250, height: 1000 },
  phone: { width: 1000, height: 1000 },
};
const OUT = new URL("../public/images/launcher/", import.meta.url).pathname;

const writeWebp = (from, name, quality) =>
  execFileSync("magick", [from, "-quality", `${quality}`, "-define", "webp:method=6", join(OUT, `${name}.webp`)]);

const isLoadingScreenGone = () => {
  const { place, bootCover } = document.documentElement.dataset;
  const shell = document.getElementById("boot-shell");
  return Boolean(place) && bootCover === undefined && (!shell || getComputedStyle(shell).visibility === "hidden");
};

const hideInterface = async () => {
  const { name } = performance.getEntriesByType("resource").find((file) => file.name.includes("/game-layers.ts"));
  const { launcherLayers } = await import(name);
  Object.defineProperty(launcherLayers, "shown", { get: () => [] });
  launcherLayers.changed = true;
  globalThis.isInterfaceBare = () => !launcherLayers.changed;
};

const framesDrawnBare = (wanted) => {
  if (!globalThis.isInterfaceBare()) return false;
  globalThis.framesDrawn = (globalThis.framesDrawn ?? 0) + 1;
  return globalThis.framesDrawn > wanted;
};

const shoot = async (browser, [name, viewport], folder) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: PIXELS, ignoreHTTPSErrors: true });
  await page.addInitScript(() => performance.setResourceTimingBufferSize(10_000));
  await page.goto(values.url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(isLoadingScreenGone, null, { timeout: PLACE_MS });
  await page.evaluate(hideInterface);
  await page.waitForFunction(framesDrawnBare, SETTLED_FRAMES, { polling: "raf", timeout: PLACE_MS });
  const shot = join(folder, `${name}.png`);
  await page.screenshot({ path: shot });
  await page.close();
  writeWebp(shot, `home-${name}`, 78);
};

const folder = mkdtempSync(join(tmpdir(), "first-screen-"));
const browser = await chromium.launch({
  executablePath: values.chrome,
  args: ["--use-angle=vulkan", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--enable-unsafe-webgpu"],
});
try {
  await Promise.all(Object.entries(SHOTS).map((shot) => shoot(browser, shot, folder)));
} finally {
  await browser.close();
  rmSync(folder, { recursive: true });
}
