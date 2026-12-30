import type { AchievementStanding, GloryStanding } from "@bibliothecadao/eternum/game-client";
import { formatAmount } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { achievementLine } from "@realms-world/identity";
import { useEffect, useRef } from "react";

import { seeLine, useOpeningStore } from "../opening/opening-store";

type StepsDone = Pick<AchievementStanding, "name" | "stepsDone" | "steps">;
export type SeenLines = ReadonlySet<string> | null;

export const achievementBadge = (steps: number) =>
  steps > 0 ? { count: formatAmount(steps), label: words.achievements.newSteps(steps) } : undefined;

export const lastStepLine = ({ name, stepsDone }: StepsDone): string => achievementLine(name, stepsDone);

const isSeen = ({ name, stepsDone, steps }: StepsDone, seen: ReadonlySet<string>): boolean =>
  steps.slice(stepsDone - 1).some((_, further) => seen.has(achievementLine(name, stepsDone + further)));

export const isNewStep = (each: StepsDone, seen: SeenLines): boolean =>
  seen !== null && each.stepsDone > 0 && !isSeen(each, seen);

export const newStepsOf = ({ places }: GloryStanding, seen: SeenLines): AchievementStanding[] =>
  places.flatMap(({ achievements }) => achievements.filter((each) => isNewStep(each, seen)));

export const useSeenLines = (): SeenLines => useOpeningStore(({ seen, status }) => (status === "ready" ? seen : null));

export const useSeenOnceLeft = (page: string | null, newLines: readonly string[]): void => {
  const shown = useRef(newLines);
  const standing = useRef<string | null>(null);
  useEffect(() => {
    standing.current = page;
    return () => {
      standing.current = null;
      const lines = shown.current;
      queueMicrotask(() => {
        if (standing.current !== page) lines.forEach((line) => void seeLine(line));
      });
    };
  }, [page]);
  useEffect(() => {
    shown.current = newLines;
  });
};
