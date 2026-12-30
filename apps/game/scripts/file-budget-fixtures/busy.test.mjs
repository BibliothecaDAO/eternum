import { it } from "vitest";

it.runIf(process.env.FILE_BUDGET_FIXTURES === "1")("works the CPU for 1.5 s", () => {
  const atStart = process.threadCpuUsage();
  const used = () => {
    const { user, system } = process.threadCpuUsage(atStart);
    return user + system;
  };
  while (used() < 1_500_000);
});
