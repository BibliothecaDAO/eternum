import { useCallback } from "react";

import { useNowSeconds } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";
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
import { formatClockTime, ResourcesIds, sharedWords } from "@bibliothecadao/types";

import { dayClock } from "../hud/day-clock";

const BOON_ICONS = {
  Traveller: { boon: "triumph-second-wind", bane: "bane-mist-tide" },
  Hunter: { boon: "triumph-spoils", bane: "bane-altar-curse" },
  Worker: { boon: resourceMeaning(ResourcesIds.Wheat), bane: "bane-ash-fall" },
  Warrior: { boon: "triumph-pale-moon", bane: "bane-blood-moon" },
} as const satisfies Record<BoonKind, { boon: IconMeaning; bane: IconMeaning }>;

export interface BoonFace {
  effect: "boon" | "bane";
  kind: BoonKind;
  icon: IconMeaning;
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
  icon: BOON_ICONS[kind][effect],
  name: sharedWords.boons[kind][effect],
});

export const facesInForce = (day: Parameters<typeof boonsInForce>[0]): BoonFace[] => {
  const { boon, banes } = boonsInForce(day);
  return [...(boon ? [boonFace(boon, "boon")] : []), ...banes.map((kind) => boonFace(kind, "bane"))];
};

export type { BoonDay, BoonKind };

const BOONS_TODAY_MODELS = [...BOON_MODELS, "GameRegistry", "SliceRules", "SettlementRules", "Structure"] as const;

export const useBoonsToday = (realm: NativeRows["Structure"] | null): readonly BoonToday[] => {
  const now = useNowSeconds();
  const select = useCallback(
    (store: NativeFactStore) => (realm ? readBoonsToday(store, realm, now) : []),
    [realm, now],
  );
  return useNativeSelection(BOONS_TODAY_MODELS, select);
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
