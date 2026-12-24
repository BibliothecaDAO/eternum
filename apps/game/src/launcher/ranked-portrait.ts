import type { Rank } from "@/three/ui/parts/ranked-face";
import { portrait } from "@/three/ui/ui-kit";
import { row, type UiBox } from "@/three/ui/ui-node";

interface RankedPlayer {
  portraitUrl: string | null;
  own: boolean;
  rank: Rank | undefined;
}

interface RingRoom {
  ring: number;
  room: number;
}

export const CHAT_FACE: RingRoom = { ring: 32, room: 60 };

export const ROW_FACE = {
  phone: { ring: 26, room: 54, letters: 13 },
  desktop: { ring: 28, room: 62, letters: 15 },
} as const;

export const rankedPortrait = (
  { portraitUrl, own, rank }: RankedPlayer,
  { ring, room }: RingRoom,
  pressed?: { press: () => void; label: string },
): UiBox => {
  const ranked = { rank, room: rank && room };
  return row([portrait(portraitUrl, own, ring, pressed ? { ...ranked, ...pressed } : ranked)], {
    width: room,
    height: ring,
    justify: "center",
  });
};
