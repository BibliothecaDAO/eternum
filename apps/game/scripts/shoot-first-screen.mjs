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
const FAINT = 14;
const SETTLES_MS = 1_500;
const LIGHTS_WIDTH = 1200;
const PLACE_MS = 25_000;
const LAMP = { color: [255, 186, 104], power: 0.6, reach: 0.05 };
const BESIDE_EACH_OTHER = {
  lit: [
    [-0.07, -0.14, 0.08, 0],
    [-0.12, 0.015, -0.04, 0.09],
    [0.045, 0.015, 0.125, 0.09],
    [-0.49, -0.49, -0.33, -0.1],
  ],
  lamp: [-0.53, 0.23],
};
const ABOVE_EACH_OTHER = {
  lit: [
    [-0.045, -0.062, 0.04, -0.005],
    [-0.075, 0.005, -0.025, 0.055],
    [0.02, 0.005, 0.07, 0.055],
    [-0.17, -0.35, -0.055, -0.12],
  ],
  lamp: [-0.107, 0.225],
};
const SHOTS = {
  desktop: { viewport: { width: 1980, height: 900 }, lights: { ...BESIDE_EACH_OTHER, framed: "height" } },
  tablet: { viewport: { width: 1250, height: 1000 }, lights: { ...BESIDE_EACH_OTHER, framed: "width" } },
  phone: { viewport: { width: 1000, height: 1000 }, lights: { ...ABOVE_EACH_OTHER, framed: "height" } },
};
const BAR = { width: 160, height: 52, scale: 2 };
const OUT = new URL("../public/images/launcher/", import.meta.url).pathname;

const writeWebp = (from, name, quality) =>
  execFileSync("magick", [from, "-quality", `${quality}`, "-define", "webp:method=6", join(OUT, `${name}.webp`)]);

const pixelsOf = (picture, change = []) => {
  const args = [picture, "-resize", `${LIGHTS_WIDTH}x`, ...change, "-depth", "8", "rgb:-"];
  const pixels = execFileSync("magick", args, { maxBuffer: 1 << 28 });
  return { pixels, width: LIGHTS_WIDTH, height: pixels.length / 3 / LIGHTS_WIDTH };
};

const isLight = ([red, green, blue], [redAround, , blueAround]) => {
  const isFlame = red > 215 && green > 0.55 * red && blue < 0.7 * red && red - redAround > 42;
  const isRift = blue > 190 && Math.min(red, green) < 0.75 * blue && blue - blueAround > 60;
  return isFlame || isRift;
};

const isWithin = ([left, top, right, foot], x, y) => x > left && x < right && y > top && y < foot;

const placeIn =
  ({ width, height, frame }) =>
  (at) => {
    const pixel = at / 3;
    return [((pixel % width) - width / 2) / frame, (Math.floor(pixel / width) - height / 2) / frame];
  };

const addLamp = (lights, place, [right, down]) => {
  for (let at = 0; at < lights.length; at += 3) {
    const [x, y] = place(at);
    const share = LAMP.power * Math.exp(-(((x - right) ** 2 + (y - down) ** 2) / LAMP.reach ** 2));
    LAMP.color.forEach((channel, offset) => {
      lights[at + offset] = Math.max(lights[at + offset], channel * share);
    });
  }
};

const onNothing = (lights) => {
  const shown = Buffer.alloc((lights.length / 3) * 4);
  for (let from = 0, to = 0; from < lights.length; from += 3, to += 4) {
    const strength = Math.max(lights[from], lights[from + 1], lights[from + 2]);
    for (let channel = 0; channel < 3; channel += 1)
      shown[to + channel] = strength === 0 ? 0 : (lights[from + channel] * 255) / strength;
    shown[to + 3] = Math.max(0, strength - FAINT) * (255 / (255 - FAINT));
  }
  return shown;
};

const writeLights = (shot, name, { lit, lamp, framed }) => {
  const { pixels, width, height } = pixelsOf(shot);
  const around = pixelsOf(shot, ["-blur", "0x14"]).pixels;
  const place = placeIn({ width, height, frame: framed === "width" ? width / 1.6 : height });
  for (let at = 0; at < pixels.length; at += 3) {
    const isLit = lit.some((box) => isWithin(box, ...place(at)));
    if (!isLit || !isLight(pixels.subarray(at, at + 3), around.subarray(at, at + 3))) pixels.fill(0, at, at + 3);
  }
  const raw = ["-size", `${width}x${height}`, "-depth", "8", "rgb:-"];
  const glow = (reach, power) => ["(", "-clone", "0", "-blur", `0x${reach}`, "-evaluate", "multiply", `${power}`, ")"];
  const spread = [...glow(2, 2), ...glow(9, 4), "-compose", "screen", "-delete", "0", "-composite"];
  const lights = execFileSync("magick", [...raw, ...spread, "-depth", "8", "rgb:-"], {
    input: pixels,
    maxBuffer: 1 << 28,
  });
  addLamp(lights, place, lamp);
  const file = join(OUT, `${name}.webp`);
  const shown = ["-size", `${width}x${height}`, "-depth", "8", "rgba:-", "-resize", "60%", "-quality", "40", file];
  execFileSync("magick", shown, { input: onNothing(lights) });
};

const hideInterface = async () => {
  const { name } = performance.getEntriesByType("resource").find((file) => file.name.includes("/game-layers.ts"));
  const { launcherLayers } = await import(name);
  Object.defineProperty(launcherLayers, "shown", { get: () => [] });
};

const drawBar = async ({ width, height, scale }) => {
  const { drawTile, tileMargin } = await import("/src/three/ui/ui-tile-pen.ts");
  const canvas = document.createElement("canvas");
  const margin = tileMargin({ face: "well" });
  canvas.width = (width + margin * 2) * scale;
  canvas.height = (height + margin * 2) * scale;
  drawTile(canvas.getContext("2d"), { face: "well", state: "rest" }, { width, height }, scale, canvas);
  return canvas.toDataURL("image/png").split(",")[1];
};

const shoot = async (browser, [name, { viewport, lights }], folder) => {
  const page = await browser.newPage({ viewport, deviceScaleFactor: PIXELS, ignoreHTTPSErrors: true });
  await page.addInitScript(() => performance.setResourceTimingBufferSize(10_000));
  await page.goto(values.url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.documentElement.dataset.place, null, { timeout: PLACE_MS });
  await page.evaluate(hideInterface);
  await page.waitForTimeout(SETTLES_MS);
  const shot = join(folder, `${name}.png`);
  await page.screenshot({ path: shot });
  if (name === "desktop") {
    const bar = join(folder, "bar.png");
    writeFileSync(bar, Buffer.from(await page.evaluate(drawBar, BAR), "base64"));
    writeWebp(bar, "bar", 90);
  }
  await page.close();
  writeWebp(shot, `home-${name}`, 78);
  writeLights(shot, `home-${name}-lights`, lights);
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
