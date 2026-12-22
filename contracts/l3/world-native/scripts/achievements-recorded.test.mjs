import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const sources = fileURLToPath(new URL("../src", import.meta.url));
const table = join(sources, "achievements.cairo");

const names = [...readFileSync(table, "utf8").matchAll(/^pub const ([A-Z_]+): u8 = \d+;$/gm)].map(([, name]) => name);

const logic = readdirSync(join(sources, "logic"), { recursive: true })
  .filter((path) => path.endsWith(".cairo"))
  .map((path) => readFileSync(join(sources, "logic", path), "utf8"))
  .join("\n")
  .replace(/^\s*use [^;]*;/gm, "");

test("play records every achievement of the table", () => {
  assert.equal(names.length, 22);
  assert.deepEqual(
    names.filter((name) => !new RegExp(`\\b${name}\\b`).test(logic)),
    [],
  );
});
