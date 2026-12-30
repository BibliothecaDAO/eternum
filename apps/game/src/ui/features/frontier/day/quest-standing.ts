import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { HudLook } from "@/three/ui/hud-look";
import type { UiColor } from "@/three/ui/ui-node";

type QuestState = "running" | "done" | "collected";

export type QuestStanding = "running" | "completed" | "collected";

interface StandingLook {
  tone: keyof HudLook["tone"];
  badge: "count" | "claim" | IconMeaning;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { tone: "rim", badge: "count", waits: false },
  completed: { tone: "good", badge: "claim", waits: true },
  collected: { tone: "gold", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export const questStanding = ({ state }: { state: QuestState }): QuestStanding =>
  state === "done" ? "completed" : state;

export const standingColor = ({ tone }: HudLook, standing: QuestStanding): UiColor =>
  tone[QUEST_STANDINGS[standing].tone];
