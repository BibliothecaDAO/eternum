import { expect, it } from "vitest";

import { readGraphicsPreferences, writeGraphicsPreferences } from "./graphics-preferences";

const storageWith = (entries: Record<string, string>) => {
  const values = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

const ASYNC_COMPILES = { compilesShadersSynchronously: false, isPhone: true };
const SYNC_COMPILES = { compilesShadersSynchronously: true, isPhone: true };
const SYNC_COMPILING_DESKTOP = { compilesShadersSynchronously: true, isPhone: false };

it("draws a first visit at High with shadows, and keeps a chosen quality and shadows across reloads", () => {
  const storage = storageWith({});
  expect(readGraphicsPreferences(storage, ASYNC_COMPILES)).toEqual({ quality: "high", shadows: true });
  writeGraphicsPreferences(storage, { quality: "low", shadows: false });
  expect(readGraphicsPreferences(storage, ASYNC_COMPILES)).toEqual({ quality: "low", shadows: false });
});

it("draws a first visit at High on a desktop that compiles shaders one at a time, as Firefox does on WebGL2", () => {
  expect(readGraphicsPreferences(storageWith({}), SYNC_COMPILING_DESKTOP)).toEqual({ quality: "high", shadows: true });
});

it("draws a first visit at Balanced on a phone that compiles shaders one at a time, and keeps a chosen quality there", () => {
  const storage = storageWith({});
  expect(readGraphicsPreferences(storage, SYNC_COMPILES)).toEqual({ quality: "balanced", shadows: true });
  writeGraphicsPreferences(storage, { quality: "high", shadows: true });
  expect(readGraphicsPreferences(storage, SYNC_COMPILES)).toEqual({ quality: "high", shadows: true });
});

it("keeps a player's stored choice under its name", () => {
  expect(
    readGraphicsPreferences(storageWith({ "eternum-graphics": '{"quality":"high","shadows":true}' }), SYNC_COMPILES),
  ).toEqual({
    quality: "high",
    shadows: true,
  });
  expect(
    readGraphicsPreferences(
      storageWith({ "eternum-graphics": '{"quality":"balanced","shadows":false}' }),
      ASYNC_COMPILES,
    ),
  ).toEqual({
    quality: "balanced",
    shadows: false,
  });
});

it("falls back to the device's default on an unknown or unreadable stored value", () => {
  expect(
    readGraphicsPreferences(storageWith({ "eternum-graphics": '{"quality":"ultra"}' }), ASYNC_COMPILES).quality,
  ).toBe("high");
  expect(readGraphicsPreferences(storageWith({ "eternum-graphics": "{" }), SYNC_COMPILES)).toEqual({
    quality: "balanced",
    shadows: true,
  });
  expect(readGraphicsPreferences(null, ASYNC_COMPILES)).toEqual({ quality: "high", shadows: true });
});
