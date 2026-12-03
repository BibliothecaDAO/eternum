import { runWithFrameWorkOwner } from "../frame-work-owner";

export interface WorldmapCriticalManagerCatchUpFailure {
  label: string;
  reason: unknown;
}

interface WorldmapCriticalManagerCatchUpTask {
  label: string;
  prewarm: () => Promise<void>;
  run: () => Promise<void>;
  recover: () => void;
}

interface RunWorldmapCriticalManagerCatchUpInput {
  managers: WorldmapCriticalManagerCatchUpTask[];
  timeoutMs: number;
}

interface FailedWorldmapCriticalManagerCatchUp {
  failure: WorldmapCriticalManagerCatchUpFailure;
  recover: () => void;
}

type CriticalManagerCatchUpResult = { status: "converged" } | { status: "failed" | "timed_out"; reason: unknown };

interface HandleWorldmapCriticalManagerCatchUpFailuresInput {
  chunkKey: string;
  failures: WorldmapCriticalManagerCatchUpFailure[];
  onManagerFailure: (failure: WorldmapCriticalManagerCatchUpFailure) => void;
  scheduleRecovery: (chunkKey: string, failingManagers: string[]) => void;
}

export function handleWorldmapCriticalManagerCatchUpFailures(
  input: HandleWorldmapCriticalManagerCatchUpFailuresInput,
): number {
  if (input.failures.length === 0) {
    return 0;
  }

  input.failures.forEach((failure) => {
    input.onManagerFailure(failure);
  });

  input.scheduleRecovery(
    input.chunkKey,
    input.failures.map((failure) => failure.label),
  );

  return input.failures.length;
}

export async function runWorldmapCriticalManagerCatchUp(
  input: RunWorldmapCriticalManagerCatchUpInput,
): Promise<WorldmapCriticalManagerCatchUpFailure[]> {
  const failedManagers = await Promise.all(
    input.managers.map((manager) => settleCriticalManagerCatchUp(manager, input)),
  );
  const recoverableFailures = failedManagers.filter(
    (failure): failure is FailedWorldmapCriticalManagerCatchUp => failure !== null,
  );

  recoverableFailures.forEach((failure) => {
    failure.recover();
  });

  return recoverableFailures.map((failure) => failure.failure);
}

async function settleCriticalManagerCatchUp(
  manager: WorldmapCriticalManagerCatchUpTask,
  input: RunWorldmapCriticalManagerCatchUpInput,
): Promise<FailedWorldmapCriticalManagerCatchUp | null> {
  const result = (await prewarmCriticalManager(manager)) ?? (await settleCriticalManagerPromise(manager, input));
  if (result.status === "converged") {
    return null;
  }

  return {
    failure: {
      label: manager.label,
      reason: result.reason,
    },
    recover: manager.recover,
  };
}

async function prewarmCriticalManager(
  manager: WorldmapCriticalManagerCatchUpTask,
): Promise<CriticalManagerCatchUpResult | null> {
  try {
    await manager.prewarm();
    return null;
  } catch (reason) {
    return { status: "failed", reason };
  }
}

async function settleCriticalManagerPromise(
  manager: WorldmapCriticalManagerCatchUpTask,
  input: RunWorldmapCriticalManagerCatchUpInput,
): Promise<CriticalManagerCatchUpResult> {
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  const settled = runCriticalManagerCatchUpTask(manager).then(
    (): CriticalManagerCatchUpResult => ({ status: "converged" }),
    (reason): CriticalManagerCatchUpResult => ({ status: "failed", reason }),
  );
  settled.catch(() => undefined);
  if (input.timeoutMs <= 0) {
    return await settled;
  }

  const timeout = new Promise<CriticalManagerCatchUpResult>((resolve) => {
    timeoutHandle = setTimeout(
      () =>
        resolve({
          status: "timed_out",
          reason: new Error(`Critical ${manager.label} manager catch-up timed out after ${input.timeoutMs}ms`),
        }),
      input.timeoutMs,
    );
  });

  try {
    return await Promise.race([settled, timeout]);
  } finally {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  }
}

function runCriticalManagerCatchUpTask(manager: WorldmapCriticalManagerCatchUpTask): Promise<void> {
  try {
    return runWithFrameWorkOwner(`catchup:${manager.label}`, manager.run);
  } catch (error) {
    return Promise.reject(error);
  }
}
