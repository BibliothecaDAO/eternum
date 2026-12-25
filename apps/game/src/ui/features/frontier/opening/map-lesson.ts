import { useEffect } from "react";
import { sameValue, useKept } from "@/hooks/use-kept";
import { type MapLesson, showLessonOnMap } from "@/three/scenes/worldmap-lesson-request";
import { canWin } from "./opening";
import type { TutorialDisplay } from "./opening-state";

const mapLessonOf = (line: TutorialDisplay | null): MapLesson | null => {
  if (line?.moment === "explore" && line.status === "showing") return { kind: "explore" };
  const readiesForFight = line?.moment === "explore" || (line?.moment === "attack" && line.status === "showing");
  const target = readiesForFight ? line?.rules.firstFight : undefined;
  return target && canWin(target) ? { kind: "attack", tile: target.tile } : null;
};

export const useMarkMapLesson = (line: TutorialDisplay | null): void => {
  const lesson = useKept(mapLessonOf(line), sameValue);
  useEffect(() => showLessonOnMap(lesson), [lesson]);
  useEffect(() => () => showLessonOnMap(null), []);
};
