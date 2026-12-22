import { nativeRaceConstants, type TriumphStage } from "@bibliothecadao/eternum/game-client";
import type { HeraldAspectBane } from "@bibliothecadao/eternum/game-sync";
import type { AspectId } from "@bibliothecadao/types";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { heraldBaneFace, type BaneFace } from "../day/bane-face";

export const TRIUMPH_ICONS = {
  1: "triumph-clear-mist",
  2: "triumph-second-wind",
  3: "triumph-pale-moon",
  4: "triumph-spoils",
} as const satisfies Record<TriumphStage, IconMeaning>;

export interface StageTriumphSpec {
  stage: TriumphStage;
  name: string;
  height: number;
  rule: string | null;
}

export type TriumphStatus = "active" | "scheduled" | "past" | "locked" | "unknown";

export interface AspectTriumphChip extends StageTriumphSpec {
  status: TriumphStatus;
  day: number | null;
  timeLeft?: string;
}

export interface AspectStatusBadge {
  kind: "boon" | "scheduled" | "bane";
  label: string;
  detail: string;
  icon: IconMeaning;
}

export interface AspectCardData {
  aspectId: AspectId;
  height: number;
  finishHeight: number;
  stage: number;
  stages: number;
  members: number | null;
  own: boolean;
  altar: { charge: number; threshold: number } | null;
  baneState?: "known" | "unknown";
  badges: readonly AspectStatusBadge[];
  triumphs: readonly AspectTriumphChip[];
}

export function triumphTimingLine(triumph: Pick<AspectTriumphChip, "status" | "day" | "timeLeft">): string | null {
  if (triumph.status === "active") {
    return triumph.timeLeft ? words.triumph.activeLeft(triumph.timeLeft) : words.triumph.activeToday;
  }
  if (triumph.status === "scheduled") return words.triumph.startsTomorrow;
  if (triumph.status === "past" && triumph.day !== null) return words.triumph.ranDay(triumph.day);
  return null;
}

export function buildAspectTriumphs(
  specs: readonly StageTriumphSpec[],
  daysByStage: ReadonlyMap<TriumphStage, number>,
  todayIndex: number | null,
  timeLeft?: string,
): AspectTriumphChip[] {
  return specs.map((spec) => {
    const dayIndex = daysByStage.get(spec.stage);
    if (dayIndex === undefined) {
      return { ...spec, status: "locked", day: null };
    }
    const displayDay = dayIndex + 1;
    if (todayIndex === null) {
      return { ...spec, status: "unknown", day: displayDay };
    }
    if (dayIndex === todayIndex) {
      return { ...spec, status: "active", day: displayDay, timeLeft };
    }
    if (dayIndex > todayIndex) {
      return { ...spec, status: "scheduled", day: displayDay };
    }
    return { ...spec, status: "past", day: displayDay };
  });
}

export function boonBadgesFromTriumphs(chips: readonly AspectTriumphChip[]): AspectStatusBadge[] {
  const badges: AspectStatusBadge[] = [];
  for (const chip of chips) {
    if (chip.status !== "active" && chip.status !== "scheduled") continue;
    const timing = triumphTimingLine(chip) ?? words.triumph.activeToday;
    const detail = chip.rule ? `${chip.rule} · ${timing}` : timing;
    badges.push({
      kind: chip.status === "active" ? "boon" : "scheduled",
      label:
        chip.status === "active"
          ? words.triumph.activeChip(chip.name, chip.timeLeft)
          : words.triumph.scheduledChip(chip.name),
      detail,
      icon: TRIUMPH_ICONS[chip.stage],
    });
  }
  return badges;
}

function badgeFromBaneFace(face: BaneFace, timeLeft?: string): AspectStatusBadge {
  return {
    kind: "bane",
    label: words.triumph.baneBadge(face.kind === "team" ? face.title : face.name, timeLeft),
    detail: face.effect,
    icon: face.icon,
  };
}

export function heraldBaneBadge(
  bane: HeraldAspectBane | null | undefined,
  timeLeft?: string,
): AspectStatusBadge | null {
  if (!bane) return null;
  const face = heraldBaneFace(bane);
  return face ? badgeFromBaneFace(face, timeLeft) : null;
}

export const isStatusLoading = ({ baneState, triumphs }: AspectCardData): boolean =>
  baneState === "unknown" || triumphs.some(({ status }) => status === "unknown");

export function completedStagesOf(
  height: number,
  finishHeight: number,
  stages: number = nativeRaceConstants.STAGE_COUNT,
): number {
  if (finishHeight <= 0) return 0;
  if (height >= finishHeight) return stages;
  const stageHeight = finishHeight / stages;
  return Math.min(stages, Math.floor(Math.max(0, height) / stageHeight));
}
