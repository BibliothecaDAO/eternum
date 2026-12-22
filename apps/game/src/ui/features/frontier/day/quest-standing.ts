import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { QUEST_TONES, type QuestTone } from "@/ui/design-system/kit/quest-panel";
import type { CSSProperties } from "react";

type QuestState = "running" | "done" | "collected";

export type QuestStanding = "running" | "completed" | "collected";

interface StandingLook {
  tone: QuestTone;
  badge: "count" | IconMeaning;
  waits: boolean;
}

export const QUEST_STANDINGS = {
  running: { tone: "quest", badge: "count", waits: false },
  completed: { tone: "done", badge: "check", waits: true },
  collected: { tone: "claimed", badge: "check", waits: false },
} as const satisfies Record<QuestStanding, StandingLook>;

export const questStanding = ({ state }: { state: QuestState }): QuestStanding =>
  state === "done" ? "completed" : state;

export const standingStyle = (standing: QuestStanding): CSSProperties =>
  ({ "--standing": QUEST_TONES[QUEST_STANDINGS[standing].tone] }) as CSSProperties;
