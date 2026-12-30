import { it } from "vitest";

it.runIf(process.env.FILE_BUDGET_FIXTURES === "1")("waits 2 s doing nothing", () => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2_000);
});
