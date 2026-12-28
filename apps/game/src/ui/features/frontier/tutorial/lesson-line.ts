import { type LessonDoor, type LessonLine, type LessonLines, words } from "@/ui/design-system/kit/words";

import type { PhoneFoot } from "../frame/phone-foot";

export type LessonScreen = "desktop" | PhoneFoot;

const { doors, goTo } = words.opening;
const IN_THE_PHONE_BAR: readonly LessonDoor[] = [doors.realm, doors.surface, doors.armies, doors.menu];

export const lineOn = (line: LessonLine | LessonLines, screen: LessonScreen): LessonLine => {
  const chosen = hasLinePerScreen(line) ? linePerScreen(line, screen) : line;
  return isBehindBack(chosen, screen) ? goTo.bar : chosen;
};

export const saidWith = (line: LessonLine, day: number | undefined): string =>
  typeof line === "string" ? line : line.says(...line.path.map((nameOn) => nameOn(day)));

const hasLinePerScreen = (line: LessonLine | LessonLines): line is LessonLines =>
  typeof line !== "string" && "desktop" in line;

const linePerScreen = (lines: LessonLines, screen: LessonScreen): LessonLine =>
  screen === "bar" ? lines.phone : (lines[screen] ?? lines.phone);

const isBehindBack = (line: LessonLine, screen: LessonScreen): boolean =>
  (screen === "armiesOpen" || screen === "armyPicked") &&
  typeof line !== "string" &&
  IN_THE_PHONE_BAR.includes(line.path[0]);
