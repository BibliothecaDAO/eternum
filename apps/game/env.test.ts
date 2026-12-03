import { afterEach, beforeEach, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  for (const key of Object.keys(import.meta.env)) if (key.startsWith("VITE_")) vi.stubEnv(key, undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("decodes every default", async () => {
  const { env } = await import("./env");
  expect(env).toStrictEqual({
    VITE_PUBLIC_RENDERER_BUILD_MODE: "webgpu-auto",
    VITE_PUBLIC_GAME_VERSION: "",
  });
  expect(console.error).not.toHaveBeenCalled();
});

it("keeps renderer resolution and strips unlisted variables", async () => {
  vi.stubEnv("VITE_PUBLIC_RENDERER_BUILD_MODE", "experimental-webgpu-force-webgl");
  vi.stubEnv("VITE_EXTRA", "strip");
  const { env } = await import("./env");
  expect(env).toMatchObject({ VITE_PUBLIC_RENDERER_BUILD_MODE: "webgpu-force-webgl" });
  expect(env).not.toHaveProperty("VITE_EXTRA");
});
