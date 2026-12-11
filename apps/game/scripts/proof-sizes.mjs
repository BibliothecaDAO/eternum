import { writeFileSync } from "node:fs";
import { join } from "node:path";

export const PROOF_SIZES = {
  s22: { name: "s22", width: 384, height: 832, scale: 2.8125, phone: true },
  s22Chrome: { name: "s22-chrome", width: 384, height: 740, scale: 2.8125, phone: true },
  narrow: { name: "narrow", width: 360, height: 740, scale: 3, phone: true },
  desktop: { name: "desktop", width: 1440, height: 900, scale: 1, phone: false },
};

const playtestSize = (width, height) => ({
  name: `${width}x${height}`,
  width,
  height,
  scale: 1,
  phone: width < 1024,
});

export const LANDSCAPE_PHONE = playtestSize(844, 390);
export const PLAYTEST_SIZES = [
  playtestSize(360, 800),
  playtestSize(390, 844),
  playtestSize(768, 1024),
  playtestSize(1280, 720),
  playtestSize(1440, 900),
  playtestSize(1920, 1080),
  playtestSize(2560, 1440),
];

export const holdSize = (devTools, size) =>
  Promise.all([
    devTools.send("Emulation.setDeviceMetricsOverride", {
      width: size.width,
      height: size.height,
      deviceScaleFactor: size.scale,
      mobile: size.phone,
    }),
    devTools.send("Emulation.setTouchEmulationEnabled", { enabled: size.phone, maxTouchPoints: 5 }),
  ]);

export const shootPage = async (devTools, out, name) => {
  const shot = join(out, `${name}.png`);
  const { data } = await devTools.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(shot, Buffer.from(data, "base64"));
  return shot;
};

export const shootBox = async (devTools, out, name, box) => {
  const shot = join(out, `${name}.png`);
  const { data } = await devTools.send("Page.captureScreenshot", {
    format: "png",
    clip: { ...box, scale: 1 },
  });
  writeFileSync(shot, Buffer.from(data, "base64"));
  return shot;
};
