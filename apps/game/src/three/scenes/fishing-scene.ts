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

interface Jetty {
  Cast: typeof import("../terrain/pond-fishing").Cast;
  step: (now: number) => FishingScene;
  leave: () => void;
}

export let atJetty: Jetty | null = null;

export function enterJetty(jetty: Jetty) {
  atJetty = jetty;
  return () => {
    if (atJetty === jetty) atJetty = null;
  };
}
