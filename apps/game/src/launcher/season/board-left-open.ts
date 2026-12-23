import { aspects, type AspectId } from "@bibliothecadao/types";

import { noteOfThisStep, noteOnThisStep } from "@/utils/page-layers";

const NOTE = "seasonBoard";

export const leaveBoardOpen = (board: AspectId | 0): void => noteOnThisStep(NOTE, board);

export const boardLeftOpen = (): AspectId | 0 | null => {
  const left = noteOfThisStep(NOTE);
  return left === 0 ? 0 : (aspects.find(({ id }) => id === left)?.id ?? null);
};
