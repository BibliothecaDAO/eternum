import { launchFailure } from "./errors";
import { Effect, Result } from "effect";
import type { CalendarStore } from "./calendar";
import { frontierSeasonRequest } from "./schemas";
import { readDueSeason, type ReadSeasonWait } from "./season-release";
import { databaseOperation, type LaunchServiceStore } from "./store";

export const runLaunchSchedule = (store: LaunchServiceStore, calendar: CalendarStore, readWait: ReadSeasonWait) =>
  runScheduleStep("schedule frontier season", async () => {
    const due = await readDueSeason(calendar, readWait, Date.now());
    if (!due) return;
    if (due.wait) console.error("season_waits_for_its_release", { ...due.phase, wait: due.wait });
    else await store.schedule(frontierSeasonRequest(due.phase));
  });

const runScheduleStep = <A>(operation: string, task: () => Promise<A>) =>
  Effect.gen(function* () {
    const result = yield* Effect.result(databaseOperation(operation, task));
    if (Result.isFailure(result))
      console.error("launch_schedule_step_failed", { operation, ...launchFailure(result.failure) });
  });
