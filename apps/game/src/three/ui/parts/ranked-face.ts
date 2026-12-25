import { type GloryTier, gloryTierName } from "@bibliothecadao/types";

import { rankRing, STOCK_FACE } from "../../constants/kit-pictures";
import type { UiLook } from "../ui-look";
import { column, image, stack, type UiBox, type UiElement, type UiImage } from "../ui-node";

export type Rank = GloryTier | "none";

export interface RankedRing {
  rank: Rank;
  room?: number;
  bladesLift?: number;
}

const FACE_SHARE = 0.95;
const RING = { across: 2.34, down: 2.24 } as const;
const TILE = { share: 1.3, rim: 3, cut: 4 } as const;
const SMALL_BELOW = 56;
const RANKS = {
  none: { hasBlades: false },
  bronze: { hasBlades: false },
  silver: { hasBlades: false },
  gold: { hasBlades: false },
  violet: { hasBlades: true },
  legend: { hasBlades: true },
} as const satisfies Record<Rank, { hasBlades: boolean }>;

const facedTile = (
  { surface }: UiLook,
  url: string | null,
  size: number,
  centred: (width: number, height: number) => readonly [number, number],
): UiBox[] | null => {
  const paint = surface.well.rest;
  if (!paint.rendered?.tile) return null;
  const whole = Math.round(size * TILE.share);
  const face = whole - TILE.rim * 2;
  return [
    column([], { width: whole, height: whole, paint, offset: centred(whole, whole) }),
    column([image(url ?? STOCK_FACE, face, { cut: TILE.cut })], { offset: centred(face, face) }),
  ];
};

const facedRing = (
  url: string | null,
  size: number,
  rank: Rank,
  centred: (width: number, height: number) => readonly [number, number],
): UiImage[] => {
  const face = Math.round(size * FACE_SHARE);
  const [across, down] = [size * RING.across, size * RING.down];
  const ring = rankRing(rank, size < SMALL_BELOW ? "small" : "large");
  return [
    { ...image(url ?? STOCK_FACE, face, { radius: face / 2 }), offset: centred(face, face) },
    { ...image(ring, across, { height: down }), silent: true, offset: centred(across, down) },
  ];
};

export const rankedFace = (
  look: UiLook,
  url: string | null,
  size: number,
  { rank, room = size, bladesLift = 0 }: RankedRing,
  pressed?: UiElement,
): UiBox => {
  const lift = RANKS[rank].hasBlades ? bladesLift : 0;
  const centred = (width: number, height: number) => [(room - width) / 2, (size - height) / 2 - lift] as const;
  const spoken = rank === "none" ? undefined : gloryTierName(rank);
  return stack((rank === "none" && facedTile(look, url, size, centred)) || facedRing(url, size, rank, centred), {
    width: room,
    height: size,
    silent: !pressed && spoken === undefined,
    element: pressed
      ? { ...pressed, label: [pressed.label, spoken].filter(Boolean).join(", ") }
      : spoken !== undefined
        ? { tag: "span", label: spoken }
        : undefined,
  });
};
