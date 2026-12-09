import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { QUEST_TONES, type QuestTone } from "@/ui/design-system/kit/quest-panel";
import { baneBroken, type BaneDay } from "@bibliothecadao/eternum";
import type { CSSProperties } from "react";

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
  tone: QuestTone;
  badge: StandingBadge;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { tone: "quest", badge: "count", waits: false },
  completed: { tone: "done", badge: "check", waits: true },
  collected: { tone: "claimed", badge: "check", waits: false },
  bane: { tone: "bane", badge: "count", waits: false },
  "bane-held": { tone: "bane-held", badge: "quorum", waits: false },
  "bane-broken": { tone: "bane-broken", badge: "chest", waits: true },
  "bane-collected": { tone: "claimed", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export function questStanding(reading: { state: QuestState; bane: BaneDay | null }, now: number): QuestStanding {
  if (!reading.bane)
    return reading.state === "running" ? "running" : reading.state === "collected" ? "collected" : "completed";
  const broken = baneBroken(reading.bane, now);
  if (reading.state === "running") return broken ? "running" : "bane";
  if (!broken) return "bane-held";
  return reading.state === "collected" ? "bane-collected" : "bane-broken";
}

export const standingStyle = (standing: QuestStanding): CSSProperties =>
  ({ "--standing": QUEST_TONES[QUEST_STANDINGS[standing].tone] }) as CSSProperties;
