import assert from "node:assert/strict";
import { test } from "node:test";
import { findHandWrittenBackoffs } from "./check-backoff-waits.mjs";

test("a wait doubled by its attempt or failure count is found, its power first or last; a balance that doubles by depth is not", () => {
  const findings = findHandWrittenBackoffs([
    { path: "apps/a.ts", text: "const wait = Math.min(RETRY_MS * 2 ** attempt, 60_000);" },
    { path: "apps/b.ts", text: "\nawait delay(BACKOFF_MS * 2 ** (attempt - 1));" },
    { path: "packages/c.ts", text: "const delay = FIRST_MS * 2 ** this.failedReconnects;" },
    { path: "apps/d.ts", text: "setTimeout(run, BASE * 2**retries);" },
    { path: "apps/g.ts", text: "const backoffMs = (attempts, pollMs) => 2 ** attempts * pollMs;" },
    { path: "apps/h.ts", text: "const heads = Math.min(2 ** (attempt - 1), CAP);" },
    { path: "apps/i.ts", text: "const wait = Math.pow(2, failures) * BASE_MS;" },
    { path: "config/e.ts", text: "siteGuardLower: 1170 * 2 ** index," },
    { path: "packages/f.ts", text: "const wait = backoff(attempt, RETRY_MS, 60_000);" },
  ]);
  assert.deepEqual(findings, [
    { path: "apps/a.ts", line: 1 },
    { path: "apps/b.ts", line: 2 },
    { path: "packages/c.ts", line: 1 },
    { path: "apps/d.ts", line: 1 },
    { path: "apps/g.ts", line: 1 },
    { path: "apps/h.ts", line: 1 },
    { path: "apps/i.ts", line: 1 },
  ]);
});
