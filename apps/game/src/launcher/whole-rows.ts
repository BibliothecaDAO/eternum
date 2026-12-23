import { sizeWithin } from "@/three/ui/ui-layout";
import type { UiBox } from "@/three/ui/ui-node";

interface RowsRoom {
  width: number;
  gap: number;
  room: number;
}

export const heightOfWholeRows = (rows: readonly UiBox[], { width, gap, room }: RowsRoom): number => {
  let height = 0;
  for (const [index, each] of rows.entries()) {
    const next = height + (index > 0 ? gap : 0) + sizeWithin(each, width).height;
    if (next > room) break;
    height = next;
  }
  return height;
};
