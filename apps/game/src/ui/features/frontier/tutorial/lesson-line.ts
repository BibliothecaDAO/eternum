import { type LessonLine, type LessonLines } from "@/ui/design-system/kit/words";

export type LessonScreen = keyof LessonLines;

export const lineOn = (line: LessonLine | LessonLines, screen: LessonScreen): LessonLine =>
  typeof line !== "string" && "desktop" in line ? line[screen] : line;

export const saidWith = (line: LessonLine, day: number | undefined): string =>
  typeof line === "string" ? line : line.says(...line.path.map((nameOn) => nameOn(day)));
