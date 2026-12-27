import { groundColor } from "@/three/managers/biome-colors";
import { MAP_GROUND_LINE, seatSide, SIDE_HEX, type Side } from "@/tokens";

import { colorOf, type UiColor } from "./ui-node";

export const ownerTint = (owner: Side | { seat: number | null }): UiColor =>
  colorOf(typeof owner === "string" ? SIDE_HEX[owner] : seatSide(owner.seat).colour);

export const groundTint = (biomeId: number | undefined, strength: number): UiColor =>
  colorOf(groundColor(biomeId), strength);

export const GROUND_LINE = colorOf(MAP_GROUND_LINE);
export const DEEP_GROUND = colorOf("#745794");
export const UNEXPLORED_GROUND = colorOf("#30204d", 0.86);
export const UNEXPLORED_LINE = colorOf("#775796", 0.75);
