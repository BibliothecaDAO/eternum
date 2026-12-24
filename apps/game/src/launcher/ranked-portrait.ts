import type { Rank } from "@/three/ui/parts/ranked-face";
import { portrait } from "@/three/ui/ui-kit";
import { row, type UiBox } from "@/three/ui/ui-node";

interface RankedPlayer {
  portraitUrl: string | null;
  own: boolean;
  rank: Rank | undefined;
}

export const rankedPortrait = (
  { portraitUrl, own, rank }: RankedPlayer,
  { ring, room }: { ring: number; room: number },
): UiBox =>
  row([portrait(portraitUrl, own, ring, rank && { rank, room })], { width: room, height: ring, justify: "center" });
