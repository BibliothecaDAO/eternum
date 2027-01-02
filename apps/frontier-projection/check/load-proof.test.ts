import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "bun:test";
import { loadPassed, recordLoadPassed } from "./load-proof";

const directory = mkdtempSync(join(tmpdir(), "load-proof-"));
afterAll(() => rmSync(directory, { recursive: true }));

test("only the files whose load test passed hold its record, however often it is written", () => {
  expect(loadPassed("a", directory)).toBe(false);
  recordLoadPassed("a", directory);
  recordLoadPassed("a", directory);
  expect([loadPassed("a", directory), loadPassed("b", directory)]).toEqual([true, false]);
});
