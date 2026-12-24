// @vitest-environment node
import sharp from "sharp";
import { expect, it } from "vitest";

import { faultInThePicture } from "./drawn-place.mjs";

const page = (drawn) =>
  sharp({ create: { width: 390, height: 844, channels: 3, background: "#000" } })
    .composite([{ input: Buffer.from(`<svg width="390" height="844">${drawn}</svg>`) }])
    .jpeg()
    .toBuffer();

const BAR = '<rect y="720" width="390" height="124" fill="#9a62e8"/>';
const CASTLE = '<rect x="120" y="230" width="140" height="220" fill="#d8d8e0"/>';

it("refuses a place where only the interface is drawn", async () => {
  expect(await faultInThePicture(await page(BAR), "Home")).toBe(
    "Home is not drawn: its picture spreads over 0 levels of grey",
  );
});

it("takes a place whose land stands behind the interface", async () => {
  expect(await faultInThePicture(await page(BAR + CASTLE), "Home")).toBeNull();
});
