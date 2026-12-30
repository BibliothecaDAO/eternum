import { afterAll, beforeAll } from "vitest";

if (typeof process.threadCpuUsage !== "function")
  throw new Error(
    `This Node (${process.version}) has no process.threadCpuUsage, which counts the CPU each test file uses for its budget.`,
  );

let atStart;
beforeAll(() => {
  atStart = process.threadCpuUsage();
});
afterAll((file) => {
  const { user, system } = process.threadCpuUsage(atStart);
  file.meta.cpuMs = (user + system) / 1_000;
});
