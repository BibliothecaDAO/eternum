import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { freeMemoryMb } from "./free-memory.mjs";

const MB = 1024 * 1024;

describe("freeMemoryMb", () => {
  let root;
  let system;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "free-memory-"));
    system = { meminfo: join(root, "meminfo"), ownGroup: join(root, "own"), groups: join(root, "groups") };
    writeFileSync(system.meminfo, `MemTotal: ${30_000 * 1024} kB\nMemAvailable: ${12_000 * 1024} kB\n`);
    writeFileSync(system.ownGroup, "0::/jobs.slice/play.scope\n");
  });
  afterEach(() => rmSync(root, { recursive: true }));

  const group = (path, { high, max = "max", current, cache = 0 }) => {
    const directory = join(system.groups, path);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "memory.high"), `${high}\n`);
    writeFileSync(join(directory, "memory.max"), `${max}\n`);
    writeFileSync(join(directory, "memory.current"), `${current}\n`);
    writeFileSync(join(directory, "memory.stat"), `anon 1\ninactive_file ${cache}\nactive_file ${cache}\n`);
  };

  it("is what the machine has when no group the run is in has a ceiling", () => {
    group("jobs.slice/play.scope", { high: "max", current: 900 * MB });
    expect(freeMemoryMb(system)).toBe(12_000);
  });

  it("is what is left under the ceiling of a group above, whose file cache can be dropped", () => {
    group("jobs.slice/play.scope", { high: "max", current: 900 * MB });
    group("jobs.slice", { high: 15_000 * MB, current: 9_000 * MB, cache: 1_000 * MB });
    expect(freeMemoryMb(system)).toBe(8_000);
  });

  it("is what the machine has when the ceiling leaves more, and nothing when the ceiling is passed", () => {
    group("jobs.slice", { high: 15_000 * MB, current: 1_000 * MB });
    expect(freeMemoryMb(system)).toBe(12_000);
    group("jobs.slice", { high: "max", max: 15_000 * MB, current: 16_000 * MB });
    expect(freeMemoryMb(system)).toBe(0);
  });

  it("is what the machine has on a system with no groups", () => {
    rmSync(system.ownGroup);
    expect(freeMemoryMb(system)).toBe(12_000);
  });
});
