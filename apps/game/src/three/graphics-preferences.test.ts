import { expect, it } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import { readGraphicsPreferences, writeGraphicsPreferences } from "./graphics-preferences";

const storageWith = (entries: Record<string, string>) => {
  const values = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

const WEBGPU_PHONE = { look: BACKEND_LOOKS.webgpu, compilesShadersSynchronously: false, isPhone: true };
const WEBGL_PHONE = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: true };
const WEBGL_DESKTOP = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: true, isPhone: false };
const WEBGL_PARALLEL_DESKTOP = {
  look: BACKEND_LOOKS["webgl2-fallback"],
  compilesShadersSynchronously: false,
  isPhone: false,
};

it("draws a first visit at High with shadows where the renderer is WebGPU, and keeps a chosen quality and shadows across reloads", () => {
  const storage = storageWith({});
  expect(readGraphicsPreferences(storage, WEBGPU_PHONE)).toEqual({ quality: "high", shadows: true });
  writeGraphicsPreferences(storage, { quality: "low", shadows: false });
  expect(readGraphicsPreferences(storage, WEBGPU_PHONE)).toEqual({ quality: "low", shadows: false });
});

it.each([
  ["a desktop on WebGL2 that compiles shaders one at a time, as Firefox does", WEBGL_DESKTOP],
  ["a desktop on WebGL2 that compiles shaders in parallel", WEBGL_PARALLEL_DESKTOP],
  ["a phone on WebGL2", WEBGL_PHONE],
])("draws a first visit at Balanced on %s", (_, device) => {
  expect(readGraphicsPreferences(storageWith({}), device)).toEqual({ quality: "balanced", shadows: true });
});

it.each([
  ["Low on a phone that reports 2 GB", WEBGL_PHONE, 2, "low"],
  ["Low on a phone that reports 4 GB, on WebGPU too", WEBGPU_PHONE, 4, "low"],
  ["High on a WebGPU phone that reports 8 GB", WEBGPU_PHONE, 8, "high"],
  ["Balanced on a WebGL2 phone whose browser does not say", WEBGL_PHONE, undefined, "balanced"],
  ["Balanced on a computer that reports 4 GB", WEBGL_DESKTOP, 4, "balanced"],
] as const)("starts a first visit at %s", (_, device, memoryGb, quality) => {
  expect(readGraphicsPreferences(storageWith({}), { ...device, memoryGb }).quality).toBe(quality);
});

it("keeps the quality a player chose on a phone that holds little", () => {
  const stored = storageWith({ "eternum-graphics": '{"quality":"high","shadows":true}' });
  expect(readGraphicsPreferences(stored, { ...WEBGL_PHONE, memoryGb: 2 }).quality).toBe("high");
});

it("keeps a quality chosen on WebGL2 over its Balanced default", () => {
  const storage = storageWith({});
  writeGraphicsPreferences(storage, { quality: "high", shadows: true });
  expect(readGraphicsPreferences(storage, WEBGL_PHONE)).toEqual({ quality: "high", shadows: true });
});

it("keeps a player's stored choice under its name", () => {
  expect(
    readGraphicsPreferences(storageWith({ "eternum-graphics": '{"quality":"high","shadows":true}' }), WEBGL_PHONE),
  ).toEqual({
    quality: "high",
    shadows: true,
  });
  expect(
    readGraphicsPreferences(
      storageWith({ "eternum-graphics": '{"quality":"balanced","shadows":false}' }),
      WEBGPU_PHONE,
    ),
  ).toEqual({
    quality: "balanced",
    shadows: false,
  });
});

it("falls back to the device's default on an unknown or unreadable stored value", () => {
  expect(
    readGraphicsPreferences(storageWith({ "eternum-graphics": '{"quality":"ultra"}' }), WEBGPU_PHONE).quality,
  ).toBe("high");
  expect(readGraphicsPreferences(storageWith({ "eternum-graphics": "{" }), WEBGL_PHONE)).toEqual({
    quality: "balanced",
    shadows: true,
  });
  expect(readGraphicsPreferences(null, WEBGPU_PHONE)).toEqual({ quality: "high", shadows: true });
});
