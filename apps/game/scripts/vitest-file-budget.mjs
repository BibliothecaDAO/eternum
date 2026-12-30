const FILE_CPU_BUDGET_MS = 30_000;

const ranTests = (file) =>
  (file.tasks ?? []).some((task) => task.result?.state === "pass" || task.result?.state === "fail");

function filesOverBudget(files, budgetMs) {
  return files.flatMap((file) => {
    const cpuMs = file.meta?.cpuMs;
    if (cpuMs === undefined)
      return ranTests(file)
        ? [`${file.name} ran with no CPU time counted: add scripts/vitest-file-cpu.setup.mjs to its setupFiles`]
        : [];
    return cpuMs > budgetMs ? [`${file.name} used ${(cpuMs / 1_000).toFixed(1)} s`] : [];
  });
}

export class FileTimeBudget {
  constructor(budgetMs = FILE_CPU_BUDGET_MS) {
    this.budgetMs = budgetMs;
  }

  onFinished(files = []) {
    const over = filesOverBudget(files, this.budgetMs);
    if (over.length === 0) return;
    console.error(
      `Test files over the ${this.budgetMs / 1_000} s of CPU each file may use:\n  ${over.join("\n  ")}\n` +
        "Test the behaviour on fewer, smaller cases, or make the code it runs faster.",
    );
    process.exitCode = 1;
  }
}
