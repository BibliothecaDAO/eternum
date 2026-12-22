import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiColor } from "@/three/ui/ui-node";
import type { CSSProperties } from "react";

type QuestState = "running" | "done" | "collected";

export type QuestStanding = "running" | "completed" | "collected";

const TONE_VARIABLES = {
  rim: "var(--hud-standing-quest)",
  good: "var(--hud-good)",
  gold: "var(--hud-standing-claimed)",
} as const satisfies Partial<Record<keyof HudLook["tone"], string>>;

interface StandingLook {
  tone: keyof typeof TONE_VARIABLES;
  badge: "count" | IconMeaning;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { tone: "rim", badge: "count", waits: false },
  completed: { tone: "good", badge: "check", waits: true },
  collected: { tone: "gold", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export const questStanding = ({ state }: { state: QuestState }): QuestStanding =>
  state === "done" ? "completed" : state;

export const standingColor = ({ tone }: HudLook, standing: QuestStanding): UiColor =>
  tone[QUEST_STANDINGS[standing].tone];

export const standingStyle = (standing: QuestStanding): CSSProperties =>
  ({ "--standing": TONE_VARIABLES[QUEST_STANDINGS[standing].tone] }) as CSSProperties;
