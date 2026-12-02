const FILE_TIME_BUDGET_MS = 30_000;

function filesOverBudget(files) {
  return files
    .filter((file) => (file.result?.duration ?? 0) > FILE_TIME_BUDGET_MS)
    .map((file) => `${file.name} took ${((file.result?.duration ?? 0) / 1_000).toFixed(1)} s`);
}

export class FileTimeBudget {
  onFinished(files = []) {
    const over = filesOverBudget(files);
    if (over.length === 0) return;
    console.error(
      `Test files over the ${FILE_TIME_BUDGET_MS / 1_000} s budget each file runs in:\n  ${over.join("\n  ")}\n` +
        "Test the behaviour on fewer, smaller cases, or make the code it runs faster.",
    );
    process.exitCode = 1;
  }
}
