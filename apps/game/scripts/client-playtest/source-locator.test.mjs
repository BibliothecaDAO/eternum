import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { sourceLocator } from "./source-locator.mjs";

const gameDir = mkdtempSync(join(tmpdir(), "source-locator-"));
const distDir = join(gameDir, "dist");

const writeChunk = (name, code, map) => {
  mkdirSync(join(distDir, "assets"), { recursive: true });
  writeFileSync(join(distDir, "assets", name), code);
  if (map) writeFileSync(join(distDir, "assets", `${name}.map`), JSON.stringify(map));
};

afterEach(() => rmSync(distDir, { recursive: true, force: true }));

describe("sourceLocator", () => {
  it("names the client's source file and line a script's position in a built chunk starts at", () => {
    writeChunk("scene.js", "a();\nb();c()", {
      version: 3,
      sources: ["../../src/three/scene.ts", "../../src/three/model.ts"],
      names: [],
      mappings: "AAAA;AAEA,ICAE",
    });
    const locate = sourceLocator(distDir, gameDir);

    expect(locate("/assets/scene.js", 0)).toBe("src/three/scene.ts:1");
    expect(locate("/assets/scene.js", 5)).toBe("src/three/scene.ts:3");
    expect(locate("/assets/scene.js", 9)).toBe("src/three/model.ts:3");
  });

  it("names nothing for a chunk without a sourcemap, a file the build lacks or a script with no position", () => {
    writeChunk("plain.js", "a()");
    writeChunk("scene.js", "a()", { version: 3, sources: ["../../src/scene.ts"], names: [], mappings: "AAAA" });
    const locate = sourceLocator(distDir, gameDir);

    expect(locate("/assets/plain.js", 0)).toBeNull();
    expect(locate("/assets/missing.js", 0)).toBeNull();
    expect(locate("/assets/scene.js", -1)).toBeNull();
    expect(locate("/assets/scene.js", undefined)).toBeNull();
    expect(locate("", 0)).toBeNull();
  });
});
