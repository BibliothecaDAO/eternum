import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiColor } from "@/three/ui/ui-node";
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

const TONE_VARIABLES = {
  rim: "var(--hud-standing-quest)",
  good: "var(--hud-good)",
  gold: "var(--hud-standing-claimed)",
  bane: "var(--hud-bane)",
  baneHeld: "var(--hud-standing-bane-held)",
} as const satisfies Partial<Record<keyof HudLook["tone"], string>>;

type StandingBadge = "count" | "quorum" | IconMeaning;

interface StandingLook {
  tone: keyof typeof TONE_VARIABLES;
  badge: StandingBadge;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { tone: "rim", badge: "count", waits: false },
  completed: { tone: "good", badge: "check", waits: true },
  collected: { tone: "gold", badge: "check", waits: false },
  bane: { tone: "bane", badge: "count", waits: false },
  "bane-held": { tone: "baneHeld", badge: "quorum", waits: false },
  "bane-broken": { tone: "good", badge: "chest", waits: true },
  "bane-collected": { tone: "gold", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export function questStanding(reading: { state: QuestState; bane: BaneDay | null }, now: number): QuestStanding {
  if (!reading.bane)
    return reading.state === "running" ? "running" : reading.state === "collected" ? "collected" : "completed";
  const broken = baneBroken(reading.bane, now);
  if (reading.state === "running") return broken ? "running" : "bane";
  if (!broken) return "bane-held";
  return reading.state === "collected" ? "bane-collected" : "bane-broken";
}

export const standingColor = ({ tone }: HudLook, standing: QuestStanding): UiColor =>
  tone[QUEST_STANDINGS[standing].tone];

export const standingStyle = (standing: QuestStanding): CSSProperties =>
  ({ "--standing": TONE_VARIABLES[QUEST_STANDINGS[standing].tone] }) as CSSProperties;
