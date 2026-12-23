import type { HudLook } from "@/three/ui/hud-look";
import type { FigureRoll } from "@/three/ui/figure-roll";
import { kitOf } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { useLandingDeltas } from "@/ui/motion/landing-hold";
import { formatGain } from "@bibliothecadao/types";
import { useEffect } from "react";

export interface Landing {
  amount: string;
  share: number;
  still: boolean;
}

const LANDING_MS = 1_400;

const landingKey = (target: string): string => `landing-${target}`;

export const useLandings = (roll: FigureRoll): ((target: string) => Landing | undefined) => {
  const deltas = useLandingDeltas();
  useEffect(() => {
    for (const [target, { at }] of Object.entries(deltas))
      if (performance.now() - at < LANDING_MS) roll.play(landingKey(target), at, LANDING_MS);
  }, [deltas, roll]);
  return (target) => {
    const delta = deltas[target];
    if (!delta) return undefined;
    const share = (performance.now() - delta.at) / LANDING_MS;
    return share < 1 ? { amount: formatGain(delta.amount), share, still: roll.isStill() } : undefined;
  };
};

export const withLanding = (look: HudLook, figure: UiBox, landing: Landing | undefined): UiBox =>
  landing
    ? kitOf(look).floating(landing.amount, "ink", { over: figure, share: landing.share, still: landing.still })
    : figure;
