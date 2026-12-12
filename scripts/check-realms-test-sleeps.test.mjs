import assert from "node:assert/strict";
import { test } from "node:test";
import { filesGainingSleeps, isRealmsTest, lowered, realSleeps, sleepsPerFile } from "./check-realms-test-sleeps.mjs";

test("a test that sleeps real time is found by its call, however it is written; a socket's own pause is not", () => {
  const sleeps = realSleeps([
    { path: "apps/realms/server/a.test.ts", text: "await pause(\n  20_000,\n);\nawait clock.advance(20_000);" },
    { path: "apps/realms/server/b.test.ts", text: "await new Promise((resolve) => setTimeout(resolve, 10));" },
    { path: "apps/realms/server/c.test.ts", text: "socket.pause();\nconst sleepy = 'pause(5)';\nawait sleep(5);" },
  ]);
  assert.deepEqual(
    sleeps.map(({ path, line }) => `${path}:${line}`),
    ["apps/realms/server/a.test.ts:1", "apps/realms/server/b.test.ts:1", "apps/realms/server/c.test.ts:3"],
  );
});

test("only apps/realms tests are read: its harness and other apps' tests are not", () => {
  assert.equal(isRealmsTest("apps/realms/server/chat/retention.test.ts"), true);
  assert.equal(isRealmsTest("apps/realms/server/workerd-harness.ts"), false);
  assert.equal(isRealmsTest("apps/value-relay/src/relay.test.ts"), false);
});

test("a file holding more sleeps than its baseline is refused; one holding as many or fewer passes", () => {
  const counts = sleepsPerFile([
    { path: "apps/realms/server/a.test.ts", line: 1 },
    { path: "apps/realms/server/a.test.ts", line: 9 },
    { path: "apps/realms/server/b.test.ts", line: 3 },
    { path: "apps/realms/server/new.test.ts", line: 4 },
  ]);
  const baseline = { "apps/realms/server/a.test.ts": 2, "apps/realms/server/b.test.ts": 4 };
  assert.deepEqual(filesGainingSleeps(counts, baseline), ["apps/realms/server/new.test.ts"]);
  assert.deepEqual(lowered(counts, baseline), {
    "apps/realms/server/a.test.ts": 2,
    "apps/realms/server/b.test.ts": 1,
  });
});
