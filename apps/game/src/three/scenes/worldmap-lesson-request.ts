import type { HexPosition } from "@bibliothecadao/types";

const LESSON_ON_MAP_EVENT = "lessonOnMapRequest";

export type MapLesson = { kind: "explore" } | { kind: "attack"; tile: HexPosition };

let shown: MapLesson | null = null;

export const showLessonOnMap = (lesson: MapLesson | null): void => {
  shown = lesson;
  window.dispatchEvent(new Event(LESSON_ON_MAP_EVENT));
};

export const lessonShownOnMap = (): MapLesson | null => shown;

export const followLessonOnMap = (follow: (lesson: MapLesson | null) => void): (() => void) => {
  const read = () => follow(shown);
  window.addEventListener(LESSON_ON_MAP_EVENT, read);
  return () => window.removeEventListener(LESSON_ON_MAP_EVENT, read);
};
