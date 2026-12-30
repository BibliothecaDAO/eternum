import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { FRONTIER_SOUNDS } from "./frontier-sounds";
import { getAllAssets } from "./registry";

const SOURCE_ROOT = join(__dirname, "../..");
const REGISTRY = join(__dirname, "registry.ts");
const PLAY_CALL = /\b(?:play|playStinger|playSound|playOnApplied|useUISound)\(([^)]*)\)/g;
const SOUND_ID = /"([a-z]+\.[a-z0-9_.-]+)"/g;

const sources = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    const isSource = /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name);
    return isSource && path !== REGISTRY && path !== join(__dirname, "frontier-sounds.ts") ? [path] : [];
  });

const files = sources(SOURCE_ROOT).map((path) => ({ path, text: readFileSync(path, "utf8") }));
const registered = new Set([...getAllAssets().map((asset) => asset.id), ...Object.keys(FRONTIER_SOUNDS)]);

const idsIn = (text: string) => [...text.matchAll(SOUND_ID)].map(([, id]) => id);

describe("sound ids", () => {
  it("play only registered sounds", () => {
    const unknown = files.flatMap(({ path, text }) =>
      [...text.matchAll(PLAY_CALL)]
        .flatMap(([, args]) => idsIn(args))
        .filter((id) => !registered.has(id))
        .map((id) => `${relative(SOURCE_ROOT, path)}: ${id}`),
    );
    expect(unknown).toEqual([]);
  });

  it("register no sound that nothing plays", () => {
    const named = new Set(files.flatMap(({ text }) => idsIn(text)));
    expect(nonEmpty(registered).filter((id) => !named.has(id))).toEqual([]);
  });
});
