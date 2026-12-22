import type { AspectId } from "@bibliothecadao/types";

import type { BoonFace } from "../day/boon-face";

export interface AltarFill {
  charge: number;
  threshold: number;
}

export interface AspectCardData {
  aspectId: AspectId;
  height: number;
  finishHeight: number;
  members: number | null;
  own: boolean;
  altar: AltarFill | null;
  effects: readonly BoonFace[] | null;
}

export const shareOf = (value: number, whole: number): number =>
  whole > 0 ? Math.min(1, Math.max(0, value / whole)) : 0;

export const altarFill = (minutes: Readonly<Record<string, number>>, threshold: number): AltarFill => ({
  charge: Object.values(minutes).reduce((sum, held) => sum + held, 0),
  threshold,
});
