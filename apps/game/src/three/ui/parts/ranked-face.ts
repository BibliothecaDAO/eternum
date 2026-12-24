import { type GloryTier, gloryTierName } from "@bibliothecadao/types";

import { rankRing, STOCK_FACE } from "../../constants/kit-pictures";
import { image, stack, type UiBox, type UiElement } from "../ui-node";

export type Rank = GloryTier | "none";

export interface RankedRing {
  rank: Rank;
  room?: number;
  bladesLift?: number;
}

const FACE_SHARE = 0.95;
const RING = { across: 2.34, down: 2.24 } as const;
const SMALL_BELOW = 56;
const RANKS = {
  none: { hasBlades: false },
  bronze: { hasBlades: false },
  silver: { hasBlades: false },
  gold: { hasBlades: false },
  violet: { hasBlades: true },
  legend: { hasBlades: true },
} as const satisfies Record<Rank, { hasBlades: boolean }>;

export const rankedFace = (
  url: string | null,
  size: number,
  { rank, room = size, bladesLift = 0 }: RankedRing,
  pressed?: UiElement,
): UiBox => {
  const face = Math.round(size * FACE_SHARE);
  const [across, down] = [size * RING.across, size * RING.down];
  const lift = RANKS[rank].hasBlades ? bladesLift : 0;
  const centred = (width: number, height: number) => [(room - width) / 2, (size - height) / 2 - lift] as const;
  const ring = rankRing(rank, size < SMALL_BELOW ? "small" : "large");
  const spoken = rank === "none" ? undefined : gloryTierName(rank);
  return stack(
    [
      { ...image(url ?? STOCK_FACE, face, { radius: face / 2 }), offset: centred(face, face) },
      { ...image(ring, across, { height: down }), silent: true, offset: centred(across, down) },
    ],
    {
      width: room,
      height: size,
      silent: !pressed && spoken === undefined,
      element: pressed
        ? { ...pressed, label: [pressed.label, spoken].filter(Boolean).join(", ") }
        : spoken !== undefined
          ? { tag: "span", label: spoken }
          : undefined,
    },
  );
};
