import { expect, it, vi } from "vitest";
import { CompressedTexture, LinearFilter, SRGBColorSpace, type DataTexture } from "three";
import { uv } from "three/tsl";
const loadKtx2Texture = vi.hoisted(() => vi.fn());
vi.mock("../utils/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../utils/utils")>()),
  loadKtx2Texture,
}));
import { markWorldInteractive } from "@/game-entry/world-interactive";
import {
  loadWeatherSpriteSheet,
  spriteSheetFrame,
  spriteSheetOffset,
  WEATHER_SPRITE_SHEETS,
} from "./weather-sprite-sheet";

it("steps frames every 50 ms and finishes a strike after all sixteen frames", () => {
  const sheet = WEATHER_SPRITE_SHEETS.lightning;
  expect(spriteSheetFrame(sheet, 49, false)).toBe(0);
  expect(spriteSheetFrame(sheet, 50, false)).toBe(1);
  expect(spriteSheetFrame(sheet, 799, false)).toBe(15);
  expect(spriteSheetFrame(sheet, 800, false)).toBeNull();
  expect(spriteSheetFrame(WEATHER_SPRITE_SHEETS.drops, 850, true)).toBe(1);
});
it("samples the top-left first frame and advances across rows without bleeding into adjacent frames", () => {
  const sheet = WEATHER_SPRITE_SHEETS.flash;
  expect(spriteSheetOffset(sheet, 0)).toEqual({ x: 0, y: 0.75 });
  expect(spriteSheetOffset(sheet, 3)).toEqual({ x: 0.75, y: 0.75 });
  expect(spriteSheetOffset(sheet, 4)).toEqual({ x: 0, y: 0.5 });
  expect(spriteSheetOffset(sheet, 15)).toEqual({ x: 0.75, y: 0 });
});
it("loads each sheet once the first view is up, shares it, swaps it into existing samples and leaves a failed one transparent", async () => {
  const decoded = new CompressedTexture([], 4, 4);
  const failure = new Error("transcode failed");
  loadKtx2Texture.mockImplementation(async (url: string) => {
    if (url === WEATHER_SPRITE_SHEETS.lightning.url) return decoded;
    throw failure;
  });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const lightning = loadWeatherSpriteSheet(WEATHER_SPRITE_SHEETS.lightning);
  const flash = loadWeatherSpriteSheet(WEATHER_SPRITE_SHEETS.flash);
  const placeholder = lightning.value as DataTexture;
  const dispose = vi.spyOn(placeholder, "dispose");
  const sample = lightning.sample(uv());
  expect(Array.from(placeholder.image.data!)).toEqual([0, 0, 0, 0]);
  expect(loadWeatherSpriteSheet(WEATHER_SPRITE_SHEETS.lightning)).toBe(lightning);
  expect(loadKtx2Texture).not.toHaveBeenCalled();

  markWorldInteractive();
  await vi.waitFor(() => {
    expect(sample.value).toBe(decoded);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("lightning-ground-flash.ktx2"), failure);
  });

  expect(loadKtx2Texture.mock.calls).toEqual([
    [WEATHER_SPRITE_SHEETS.lightning.url],
    [WEATHER_SPRITE_SHEETS.flash.url],
  ]);
  expect(decoded).toMatchObject({ colorSpace: SRGBColorSpace, minFilter: LinearFilter, generateMipmaps: false });
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(Array.from((flash.value as DataTexture).image.data!)).toEqual([0, 0, 0, 0]);
  error.mockRestore();
});
