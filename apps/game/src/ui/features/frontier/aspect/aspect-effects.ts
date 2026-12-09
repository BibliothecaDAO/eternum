import {
  baneBroken,
  DAILY_QUEST_MODELS,
  dayOf,
  readExpeditionRules,
  type ExpeditionRules,
} from "@bibliothecadao/eternum";
import {
  readActiveTriumphs,
  readAspectBaneDay,
  TRIUMPH_MODELS,
  type NativeFactStore,
} from "@bibliothecadao/eternum/game-client";
import { aspects, type AspectId } from "@bibliothecadao/types";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { baneFace } from "../day/bane-face";
import { TRIUMPH_ICONS } from "./aspect-status-model";

export interface AspectEffect {
  kind: "triumph" | "bane";
  icon: IconMeaning;
  name: string;
}

export type AspectEffects = ReadonlyMap<AspectId, readonly AspectEffect[]>;

export const ASPECT_EFFECT_MODELS = [...TRIUMPH_MODELS, ...DAILY_QUEST_MODELS];

const NO_EFFECTS: AspectEffects = new Map();

export function readAspectEffects(store: NativeFactStore, gameId: number, now: number): AspectEffects {
  const calendar = readExpeditionRules(store, gameId);
  const today = calendar ? dayOf(calendar, now) : null;
  if (!calendar || !today) return NO_EFFECTS;
  return new Map(
    aspects.map(({ id }) => [
      id,
      [...triumphsNow(store, gameId, id, calendar, now), ...baneToday(store, gameId, id, today, now)],
    ]),
  );
}

function triumphsNow(
  store: NativeFactStore,
  gameId: number,
  aspect: AspectId,
  calendar: ExpeditionRules,
  now: number,
): AspectEffect[] {
  return readActiveTriumphs(store, gameId, aspect, calendar, now).map(({ stage }) => ({
    kind: "triumph",
    icon: TRIUMPH_ICONS[stage],
    name: words.aspectPage.triumph[stage],
  }));
}

function baneToday(
  store: NativeFactStore,
  gameId: number,
  aspect: AspectId,
  today: { index: number; start: number },
  now: number,
): AspectEffect[] {
  const bane = readAspectBaneDay(store, gameId, aspect, today).known?.bane;
  if (!bane || baneBroken(bane, now)) return [];
  const face = baneFace(bane, store, gameId);
  return [{ kind: "bane", icon: face.icon, name: face.title }];
}
