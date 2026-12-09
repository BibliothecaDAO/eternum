import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { aspectMeaning, type IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import {
  baneBroken,
  type BaneDay,
  DAILY_QUEST_MODELS,
  readDailyQuest,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import {
  nativeBaneConstants as bane,
  safeInteger,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { aspectName, catalogAspectId, formatClockTime, worldBanes } from "@bibliothecadao/types";
import type { HeraldAspectBane } from "@bibliothecadao/eternum/game-sync";

import { dayClock } from "../hud/day-clock";

type WorldBaneKind = (typeof worldBanes)[number]["id"];
type BaneRules = NativeRows["BaneRules"];
export type BaneFigure = keyof typeof words.dayBanner.baneFigures;

export interface BaneFace {
  kind: "world" | "team";
  kicker: string;
  name: string;
  title: string;
  chip: string;
  effect: string;
  doubles: boolean;
  figure: BaneFigure;
  percent: number | undefined;
  mark: "▾" | "▲";
  icon: IconMeaning;
  painting: IconMeaning;
}

type WorldEffect = Pick<BaneFace, "chip" | "effect" | "figure" | "percent" | "mark" | "painting">;

const WORLD_BANE_EFFECTS = {
  [bane.BLOOD_MOON]: (rules) => ({
    chip: words.dayBanner.beastChip(rules.beast_percent),
    effect: words.dayBanner.beastBane(rules.beast_percent),
    figure: "guards",
    percent: rules.beast_percent,
    mark: "▲",
    painting: "bane-blood-moon",
  }),
  [bane.MIST_TIDE]: (rules) => ({
    chip: words.dayBanner.staminaChip(rules.stamina_percent),
    effect: words.dayBanner.staminaBane(rules.stamina_percent),
    figure: "stamina",
    percent: rules.stamina_percent,
    mark: "▾",
    painting: "bane-mist-tide",
  }),
  [bane.ASH_FALL]: (rules) => ({
    chip: words.dayBanner.productionChip(rules.production_percent),
    effect: words.dayBanner.productionBane(rules.production_percent),
    figure: "production",
    percent: rules.production_percent,
    mark: "▾",
    painting: "bane-ash-fall",
  }),
} satisfies Record<WorldBaneKind, (rules: BaneRules) => WorldEffect>;

const WORLD_BANE_ICON: IconMeaning = "bane-world";

const isWorldBaneKind = (kind: number): kind is WorldBaneKind => kind in WORLD_BANE_EFFECTS;

function teamBaneFace(source: number): BaneFace {
  const caster = catalogAspectId(source);
  return {
    kind: "team",
    kicker: words.dayBanner.teamBaneKicker,
    name: aspectName(caster),
    title: words.dayBanner.teamBaneTitle(aspectName(caster)),
    chip: words.dayBanner.heightChip,
    effect: words.dayBanner.heightBane,
    doubles: false,
    figure: "height",
    percent: undefined,
    mark: "▾",
    icon: aspectMeaning(caster),
    painting: "bane-altar-curse",
  };
}

function worldBaneFace(kind: number, rules: BaneRules): BaneFace {
  const world = worldBanes.find((each) => each.id === kind);
  if (!world || !isWorldBaneKind(kind)) throw new Error(`Unknown world bane ${kind}`);
  return {
    kind: "world",
    kicker: words.dayBanner.worldBaneKicker,
    name: world.name,
    title: words.dayBanner.worldBaneTitle(world.name),
    ...WORLD_BANE_EFFECTS[kind](rules),
    doubles: true,
    icon: WORLD_BANE_ICON,
  };
}

export function heraldBaneFace(bane: HeraldAspectBane): BaneFace | null {
  if (bane.lifted) return null;
  if (bane.kind === "team" && bane.source !== undefined) return teamBaneFace(bane.source);
  if (bane.kind === "world" && bane.world_kind !== undefined && isWorldBaneKind(bane.world_kind)) {
    const percent = bane.percent ?? 100;
    return worldBaneFace(bane.world_kind, {
      beast_percent: percent,
      stamina_percent: percent,
      production_percent: percent,
    } as BaneRules);
  }
  return null;
}

export function baneFace(day: BaneDay, store: NativeFactStore, gameId: number): BaneFace {
  if (day.type === "team") return teamBaneFace(day.source);
  const rules = store.require("BaneRules", { game_id: gameId });
  return worldBaneFace(day.kind, rules);
}

type BaneToday = BaneFace & { line: string; breakers: string; shareBroken: number };

export const useBaneToday = (realm: NativeRows["Structure"] | null): BaneToday | null => {
  const now = useNowSeconds();
  const select = useCallback(
    (store: NativeFactStore) => (realm ? readBaneToday(store, realm, now) : null),
    [realm, now],
  );
  return useNativeSelection(DAILY_QUEST_MODELS, select);
};

const readBaneToday = (store: NativeFactStore, realm: NativeRows["Structure"], now: number): BaneToday | null => {
  const rules = readExpeditionRules(store, realm.game_id);
  if (!rules) return null;
  const day = readDailyQuest(store, realm.game_id, safeInteger(realm.entity_id), now)?.reading.known?.bane;
  if (!day || baneBroken(day, now)) return null;
  const face = baneFace(day, store, realm.game_id);
  const clock = dayClock(rules, now);
  const end = formatClockTime(clock.endsAt);
  return {
    ...face,
    line: words.dayBanner.baneFigureLine(face.name, words.dayBanner.baneFigures[face.figure], face.percent, end),
    breakers: words.dayBanner.fraction(day.completed, day.required),
    shareBroken: day.required > 0 ? day.completed / day.required : 0,
  };
};
