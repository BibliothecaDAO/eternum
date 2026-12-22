import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const NOT_BUILT_YET = ["SEEKER", "BREAKER", "TACTICIAN", "ALLY", "RAIDER", "DUELIST", "WARLORD"];

const sources = fileURLToPath(new URL("../src", import.meta.url));
const table = join(sources, "achievements.cairo");

const names = [...readFileSync(table, "utf8").matchAll(/^pub const ([A-Z_]+): u8 = \d+;$/gm)].map(([, name]) => name);

const logic = readdirSync(join(sources, "logic"), { recursive: true })
  .filter((path) => path.endsWith(".cairo"))
  .map((path) => readFileSync(join(sources, "logic", path), "utf8"))
  .join("\n")
  .replace(/^\s*use [^;]*;/gm, "");

test("play records every achievement of the table but those not built yet", () => {
  assert.equal(names.length, 22);
  const unrecorded = names.filter((name) => !new RegExp(`\\b${name}\\b`).test(logic));
  assert.deepEqual(unrecorded.sort(), [...NOT_BUILT_YET].sort());
});
