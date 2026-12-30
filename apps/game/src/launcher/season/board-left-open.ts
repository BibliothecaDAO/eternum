import { aspects, type AspectId } from "@bibliothecadao/types";

import { noteOfThisStep, noteOnThisStep } from "@/utils/page-layers";

interface BoardLeft {
  board: AspectId | 0;
  at: number;
}

const NOTE = { board: "seasonBoard", at: "seasonBoardAt", past: "pastSeasons" } as const;

export const leaveBoardOpen = ({ board, at }: BoardLeft): void => {
  noteOnThisStep(NOTE.board, board);
  noteOnThisStep(NOTE.at, at);
};

export const boardLeftOpen = (): BoardLeft | null => {
  const left = noteOfThisStep(NOTE.board);
  const board = left === 0 ? 0 : aspects.find(({ id }) => id === left)?.id;
  const at = noteOfThisStep(NOTE.at);
  return board === undefined ? null : { board, at: typeof at === "number" ? at : 0 };
};

export const leavePastSeasonsOpen = (): void => noteOnThisStep(NOTE.past, 1);

export const arePastSeasonsLeftOpen = (): boolean => noteOfThisStep(NOTE.past) === 1;
