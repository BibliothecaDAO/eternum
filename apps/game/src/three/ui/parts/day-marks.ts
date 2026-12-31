import design from "../../constants/kit/look.json";
import type { BoonKind } from "@bibliothecadao/eternum/game-client";

import { courtMark } from "./court";

const boon = (path: string) => courtMark(path, design.hud.green);
const bane = (path: string) => courtMark(path, design.hud.red);

const marks = {
  Traveller: {
    boon: boon("M1 3l15 5-4 9H8l-3-4 6 1-8-5 8 2-8-4zM19 5l8 3-5 11 7 3 2 5H14l-7-3 2-4 5-1z"),
    bane: bane("M5 2h13v6H5zM7 10h10l2 8 9 2 3 5H4zM3 27h28v4H19v-2h-7v2H3zM22 4h5v6h4l-6 7-6-7h3z"),
  },
  Hunter: {
    boon: boon("M8 2l6 2 2-3 3 3 6-2-5 7h-8zM11 11h10Q39 30 23 30H9Q-7 30 11 11M16 12l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"),
    bane: bane(
      "M7 2l7 2 2-3 3 3 6-2-5 7h-8zM11 11h10Q39 30 23 30H9Q-7 30 11 11M8 17l6 2v4H9zm16 0-6 2v4h5zm-8 5-3 5h6z",
    ),
  },
  Worker: {
    boon: boon(
      "M16 0q8 8 0 14-8-6 0-14M4 7q10 2 10 11Q4 17 4 7m24 0q-10 2-10 11Q28 17 28 7M4 17q11 2 12 9 1-7 12-9-1 10-10 11v4h-4v-4Q5 27 4 17",
    ),
    bane: bane(
      "M2 15Q4 4 14 5Q12 15 2 15M6 3Q15-3 21 5L17 9Q14 2 6 3M5 19q8-6 14 0-8 7-14 0M16 14Q18 7 28 6q-1 10-12 8M23 17l-1 7 7-6q1 10-8 10v4h-4l1-8z",
    ),
  },
  Warrior: {
    boon: boon("M16 1l5 6v11H11V7zM5 18l8 3h6l8-3-1 6h-8v4l2 3h-8l2-3v-4H6zM0 4l8 5v6L3 12zm32 0-8 5v6l5-3z"),
    bane: bane(
      "M1 1l8 2 14 15 4-4 3 3-4 4 5 5-5 5-5-5-3 3-2-3 3-4L3 9zM31 1l-2 8-7 7-5-5 6-8zM9 18l2-2 5 5-3 2 2 3-2 3-3-3-5 5-4-5 5-5-4-4 3-3z",
    ),
  },
} satisfies Record<BoonKind, { boon: string; bane: string }>;

export const dayMark = (kind: BoonKind, effect: "boon" | "bane"): string => marks[kind][effect];
