import { useCallback } from "react";

import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { dayMark } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { readExpeditionRules } from "@bibliothecadao/eternum";
import {
  BOON_KINDS,
  BOON_MODELS,
  type BoonDay,
  type BoonKind,
  boonsInForce,
  isBanePercent,
  readBoonPercentAt,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { formatClockTime, sharedWords } from "@bibliothecadao/types";

import { dayClock } from "../hud/day-clock";

export interface BoonFace {
  effect: "boon" | "bane";
  kind: BoonKind;
  iconUrl: string;
  name: string;
}

export interface BoonToday extends BoonFace {
  line: string;
  onItsDay: string;
  mark: "▾" | "▲";
}

const boonFace = (kind: BoonKind, effect: BoonFace["effect"]): BoonFace => ({
  effect,
  kind,
  iconUrl: dayMark(kind, effect),
  name: sharedWords.boons[kind][effect],
});

export const facesInForce = (day: Parameters<typeof boonsInForce>[0]): BoonFace[] => {
  const { boon, banes } = boonsInForce(day);
  return [...(boon ? [boonFace(boon, "boon")] : []), ...banes.map((kind) => boonFace(kind, "bane"))];
};

export type { BoonDay, BoonKind };

const BOONS_TODAY_MODELS = [...BOON_MODELS, "GameRegistry", "SliceRules", "SettlementRules", "Structure"] as const;

export const useBoonsToday = (realm: NativeRows["Structure"] | null): readonly BoonToday[] => {
  const select = useCallback(
    (store: NativeFactStore, { blockTimestamp }: ChainTick) =>
      realm ? readBoonsToday(store, realm, blockTimestamp) : [],
    [realm],
  );
  return useTickSelection(BOONS_TODAY_MODELS, select);
};

function readBoonsToday(store: NativeFactStore, realm: NativeRows["Structure"], now: number): BoonToday[] {
  const rules = readExpeditionRules(store, realm.game_id);
  if (!rules) return [];
  const end = formatClockTime(dayClock(rules, now).endsAt);
  return BOON_KINDS.flatMap((kind) => {
    const percent = readBoonPercentAt(store, realm.game_id, realm.entity_id, now, kind) ?? 100;
    if (percent === 100) return [];
    const face = boonFace(kind, isBanePercent(kind, percent) ? "bane" : "boon");
    const figure = words.dayBanner.boonFigures[kind];
    const line = words.dayBanner.boonLine(face.name, figure, percent, end);
    const onItsDay = words.dayBanner.boonOnItsDay(face.name, figure, percent);
    return [{ ...face, line, onItsDay, mark: percent > 100 ? "▲" : "▾" }];
  });
}
