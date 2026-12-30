import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

import { FileTimeBudget } from "../vitest-file-budget.mjs";

export default defineConfig({
  test: {
    root: fileURLToPath(new URL(".", import.meta.url)),
    include: ["*.test.mjs"],
    pool: "vmThreads",
    maxWorkers: 2,
    minWorkers: 2,
    setupFiles: ["../vitest-file-cpu.setup.mjs"],
    reporters: ["default", new FileTimeBudget(1_000)],
  },
});
