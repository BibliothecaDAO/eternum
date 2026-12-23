import type { HexPosition } from "@bibliothecadao/types";
import { create } from "zustand";

export type MapLesson = { kind: "explore" } | { kind: "attack"; tile: HexPosition };

export const useMapLessonStore = create<{ lesson: MapLesson | null }>(() => ({ lesson: null }));
