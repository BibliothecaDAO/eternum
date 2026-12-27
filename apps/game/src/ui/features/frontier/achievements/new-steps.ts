import type { AchievementStanding, GloryStanding } from "@bibliothecadao/eternum/game-client";
import { achievementLine } from "@realms-world/identity";
import { useEffect } from "react";

import { seeLine, useOpeningStore } from "../opening/opening-store";

type StepsDone = Pick<AchievementStanding, "name" | "stepsDone">;
export type SeenLines = ReadonlySet<string> | null;

export const lastStepLine = ({ name, stepsDone }: StepsDone): string => achievementLine(name, stepsDone);

export const isNewStep = (each: StepsDone, seen: SeenLines): boolean =>
  seen !== null && each.stepsDone > 0 && !seen.has(lastStepLine(each));

export const newStepsOf = ({ places }: GloryStanding, seen: SeenLines): AchievementStanding[] =>
  places.flatMap(({ achievements }) => achievements.filter((each) => isNewStep(each, seen)));

export const useSeenLines = (): SeenLines => useOpeningStore(({ seen, status }) => (status === "ready" ? seen : null));

export const useSeenOnceLeft = (newLines: readonly string[]): void => {
  const lines = newLines.join();
  useEffect(() => {
    if (lines === "") return;
    return () => lines.split(",").forEach((line) => void seeLine(line));
  }, [lines]);
};
