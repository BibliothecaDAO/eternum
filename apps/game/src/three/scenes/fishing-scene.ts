import type { CaughtFish } from "@bibliothecadao/eternum";
import type { HexPosition } from "@bibliothecadao/types";

export type FishingPhase =
  | { kind: "ready" }
  | { kind: "aiming" | "waiting" | "nibble" | "bite" | "missed"; reach: number }
  | { kind: "tug"; reach: number; ring: "red" | "green" }
  | { kind: "landed"; reach: number; fish: CaughtFish }
  | { kind: "kept" | "released"; fish: CaughtFish };

export interface FishingScene {
  pond: HexPosition;
  phase: FishingPhase;
  elapsed: number;
}
