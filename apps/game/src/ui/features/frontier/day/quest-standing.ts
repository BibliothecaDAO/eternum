import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { BaneDay } from "@bibliothecadao/eternum";
import type { CSSProperties } from "react";

import { baneBroken } from "./bane-face";

type QuestState = "running" | "done" | "collected" | "again";

export type QuestStanding =
  | "running"
  | "completed"
  | "collected"
  | "bane"
  | "bane-held"
  | "bane-broken"
  | "bane-collected";

type StandingBadge = "count" | "quorum" | IconMeaning;

interface StandingLook {
  colour: string | null;
  badge: StandingBadge;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { colour: null, badge: "count", waits: false },
  completed: { colour: "var(--hud-good)", badge: "check", waits: true },
  collected: { colour: "var(--hud-standing-collected)", badge: "check", waits: false },
  bane: { colour: "var(--hud-bane)", badge: "count", waits: false },
  "bane-held": { colour: "var(--hud-standing-bane-held)", badge: "quorum", waits: false },
  "bane-broken": { colour: "var(--hud-standing-bane-broken)", badge: "chest", waits: true },
  "bane-collected": { colour: "var(--hud-standing-collected)", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export function questStanding(reading: { state: QuestState; bane: BaneDay | null }, now: number): QuestStanding {
  if (!reading.bane)
    return reading.state === "running" ? "running" : reading.state === "collected" ? "collected" : "completed";
  const broken = baneBroken(reading.bane, now);
  if (reading.state === "running") return broken ? "running" : "bane";
  if (!broken) return "bane-held";
  return reading.state === "collected" ? "bane-collected" : "bane-broken";
}

export const standingStyle = (standing: QuestStanding): CSSProperties | undefined => {
  const { colour } = QUEST_STANDINGS[standing];
  return colour ? ({ "--standing": colour } as CSSProperties) : undefined;
};
