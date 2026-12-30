import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { BOON_MODELS, readBoonDay, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { aspects, type AspectId } from "@bibliothecadao/types";

import { type BoonFace, facesInForce } from "../day/boon-face";

export type AspectEffects = ReadonlyMap<AspectId, readonly BoonFace[]>;

export const ASPECT_EFFECT_MODELS = [...BOON_MODELS, "GameRegistry", "SliceRules", "SettlementRules"] as const;

const NO_EFFECTS: AspectEffects = new Map();

export function readAspectEffects(store: NativeFactStore, gameId: number, now: number): AspectEffects {
  const calendar = readExpeditionRules(store, gameId);
  const today = calendar ? dayOf(calendar, now) : null;
  if (!today) return NO_EFFECTS;
  return new Map(
    aspects.map(({ id }) => {
      const read = readBoonDay(store, gameId, id, today.index);
      return [id, read.known ? facesInForce(read.known.day) : []];
    }),
  );
}
