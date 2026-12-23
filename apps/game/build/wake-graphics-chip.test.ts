import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";

import { GRAPHICS_POWER } from "../src/three/graphics-chip";
import { appIdentity, appIdentityHtml } from "./app-identity-html";

afterEach(() => vi.unstubAllGlobals());

const page = appIdentityHtml(appIdentity(false)).transformIndexHtml.handler(readFileSync("index.html", "utf8"));
const waking = page.match(/<script data-wakes-graphics-chip>([\s\S]*?)<\/script>/)![1]!;

const openPage = (gpu: object | undefined) => {
  const watched: string[] = [];
  let paint = (_name: string) => {};
  class Pictures {
    constructor(private readonly seen: (painted: object) => void) {}
    observe({ type }: { type: string }) {
      watched.push(type);
      if (type !== "paint") return;
      paint = (name) => this.seen({ getEntriesByName: (asked: string) => (asked === name ? [{ name }] : []) });
    }
    disconnect() {
      paint = () => {};
    }
  }
  vi.stubGlobal("PerformanceObserver", Pictures);
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("navigator", { gpu });
  new Function(waking)();
  return { watched, paint: (name: string) => paint(name) };
};

it("asks for the chip the game draws with, once, and only after the first picture is on the screen", () => {
  const requestAdapter = vi.fn(async () => null);
  const { watched, paint } = openPage({ requestAdapter });
  expect(watched).toEqual(["paint"]);
  expect(requestAdapter).not.toHaveBeenCalled();
  paint("first-paint");
  expect(requestAdapter).not.toHaveBeenCalled();
  paint("first-contentful-paint");
  paint("first-contentful-paint");
  expect(requestAdapter.mock.calls).toEqual([[{ powerPreference: GRAPHICS_POWER }]]);
});

it("waits for no picture in a browser without WebGPU", () => {
  expect(openPage(undefined).watched).toEqual([]);
});
