import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { callCircles, worldSource } from "./check-call-circles.mjs";

function circlesIn(files) {
  const dir = mkdtempSync(join(tmpdir(), "call-circles-"));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return callCircles(dir).map((refusal) => refusal.split(": ")[0]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a circle through a full path, an imported module and a local call is refused, naming its functions", () => {
  assert.deepEqual(
    circlesIn({
      "logic/sites.cairo": "pub fn clear(key: u32) {\n    crate::logic::shadow::fell(key);\n}\n",
      "logic/shadow.cairo":
        "use crate::logic::sites;\npub fn fell(key: u32) {\n    weaken(key);\n}\nfn weaken(key: u32) {\n    if key == 0 {\n        sites::clear(key);\n    }\n}\n",
    }),
    [
      "crate::logic::shadow::fell -> crate::logic::shadow::weaken -> crate::logic::sites::clear -> crate::logic::shadow::fell",
    ],
  );
});

test("a function that calls itself, imported by name or inside an inner module, is refused", () => {
  assert.deepEqual(
    circlesIn({
      "a.cairo": "use crate::b::{State::save, other as renamed};\npub fn first() {\n    save();\n    renamed();\n}\n",
      "b.cairo":
        "pub mod State {\n    pub fn save() {\n        crate::a::first();\n    }\n}\npub fn other() {\n    other();\n}\n",
    }),
    ["crate::a::first -> crate::b::State::save -> crate::a::first", "crate::b::other -> crate::b::other"],
  );
});

test("a shared step, a method, a comment and a word in a string make no circle", () => {
  assert.deepEqual(
    circlesIn({
      "logic/sites.cairo":
        'pub fn clear(row: Row) {\n    close(row);\n    crate::logic::shadow::fell(row);\n}\npub fn close(row: Row) {\n    row.clear();\n    // clear(row)\n    assert!(true, "clear(row)");\n}\n',
      "logic/shadow.cairo": "pub fn fell(row: Row) {\n    crate::logic::sites::close(row);\n}\n",
    }),
    [],
  );
});

test("no contract function calls itself through others", () => {
  assert.deepEqual(callCircles(worldSource), []);
});
