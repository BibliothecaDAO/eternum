import type { HexPosition } from "@bibliothecadao/types";

const samePlot = (a: HexPosition | undefined, b: HexPosition) => a?.col === b.col && a?.row === b.row;

export const dragPlots = (dragged: HexPosition[], plot: HexPosition, free: boolean): HexPosition[] => {
  if (samePlot(dragged.at(-2), plot)) return dragged.slice(0, -1);
  if (!free || dragged.some((each) => samePlot(each, plot))) return dragged;
  return [...dragged, plot];
};
