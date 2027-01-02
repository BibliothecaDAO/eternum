import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "bun:test";
import { countBusyChecks, repeatedlyBusy } from "./busy-checks";

const directory = mkdtempSync(join(tmpdir(), "busy-checks-"));
afterAll(() => rmSync(directory, { recursive: true }));

const check = (herald: string, busy: boolean) => repeatedlyBusy(countBusyChecks(herald, busy, directory));

test("a Herald whose load comes back busy twice in a row is named, whatever another Herald did between", () => {
  expect(check("a", true)).toEqual([]);
  expect(check("b", false)).toEqual([]);
  expect(check("a", true)).toEqual([
    "WARNING: this Herald's load came back busy 2 times in a row; Herald itself may be what makes the machine wait: compare its memory and processor time above with a calm run's",
  ]);
});

test("a judged load starts the count again", () => {
  expect(check("a", false)).toEqual([]);
  expect(check("a", true)).toEqual([]);
});
