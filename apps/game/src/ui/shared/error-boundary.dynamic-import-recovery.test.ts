/** @vitest-environment node */

import { describe, expect, it } from "vitest";

import { isDynamicImportChunkError } from "./error-boundary.dynamic-import-recovery";

describe("error-boundary dynamic import recovery", () => {
  it("detects dynamic import fetch failures", () => {
    expect(
      isDynamicImportChunkError(new TypeError("Failed to fetch dynamically imported module: /assets/chunk.js")),
    ).toBe(true);
  });

  it("detects webpack-style chunk load errors", () => {
    const error = new Error("Loading chunk 42 failed.");
    error.name = "ChunkLoadError";
    expect(isDynamicImportChunkError(error)).toBe(true);
  });

  it("does not flag unrelated runtime errors", () => {
    expect(isDynamicImportChunkError(new Error("Cannot read properties of undefined"))).toBe(false);
  });
});
