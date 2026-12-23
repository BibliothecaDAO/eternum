import { useEffect } from "react";
import { sameValue, useKept } from "@/hooks/use-kept";
import { type MapLesson, useMapLessonStore } from "@/hooks/store/use-map-lesson-store";
import type { TutorialDisplay } from "./opening-state";

export const mapLessonOf = (line: TutorialDisplay | null): MapLesson | null => {
  if (line?.moment === "explore" && line.status === "showing") return { kind: "explore" };
  const readiesForFight = line?.moment === "explore" || (line?.moment === "attack" && line.status === "showing");
  const target = readiesForFight ? line?.rules.firstFight : undefined;
  return target ? { kind: "attack", tile: target.tile } : null;
};

export const useMarkMapLesson = (line: TutorialDisplay | null): void => {
  const lesson = useKept(mapLessonOf(line), sameValue);
  useEffect(() => {
    useMapLessonStore.setState({ lesson });
    return () => useMapLessonStore.setState({ lesson: null });
  }, [lesson]);
};
