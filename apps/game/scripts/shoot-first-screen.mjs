import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
const BAR = { width: 160, height: 52, scale: 2 };
const OUT = new URL("../public/images/launcher/", import.meta.url).pathname;

const writeWebp = (from, name, quality) =>
  execFileSync("magick", [from, "-quality", `${quality}`, "-define", "webp:method=6", join(OUT, `${name}.webp`)]);

const hideInterface = async () => {
  const { name } = performance.getEntriesByType("resource").find((file) => file.name.includes("/game-layers.ts"));
  const { launcherLayers } = await import(name);
  Object.defineProperty(launcherLayers, "shown", { get: () => [] });
};

const framesDrawn = (wanted) => {
  globalThis.framesDrawn = (globalThis.framesDrawn ?? 0) + 1;
  return globalThis.framesDrawn > wanted;
};

const TILE_PEN = "/src/three/ui/ui-tile-pen.ts";
const drawBar = async ({ pen, width, height, scale }) => {
  const { drawTile, tileMargin } = await import(pen);
  const canvas = document.createElement("canvas");
  const margin = tileMargin({ face: "well" });
  canvas.width = (width + margin * 2) * scale;
  canvas.height = (height + margin * 2) * scale;
  drawTile(canvas.getContext("2d"), { face: "well", state: "rest" }, { width, height }, scale, canvas);
  return canvas.toDataURL("image/png").split(",")[1];
};

const shoot = async (browser, [name, viewport], folder) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: PIXELS, ignoreHTTPSErrors: true });
  await page.addInitScript(() => performance.setResourceTimingBufferSize(10_000));
  await page.goto(values.url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.place, null, { timeout: PLACE_MS });
  await page.evaluate(hideInterface);
  await page.waitForFunction(framesDrawn, SETTLED_FRAMES, { polling: "raf", timeout: PLACE_MS });
  const shot = join(folder, `${name}.png`);
  await page.screenshot({ path: shot });
  if (name === "desktop") {
    const bar = join(folder, "bar.png");
    writeFileSync(bar, Buffer.from(await page.evaluate(drawBar, { pen: TILE_PEN, ...BAR }), "base64"));
    writeWebp(bar, "bar", 90);
  }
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
