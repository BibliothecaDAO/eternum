import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { HUD_GLORY_WORDS } from "@/ui/design-system/kit/words";
import { configManager, DEEP_PAYOUT_MODELS } from "@bibliothecadao/eternum";
import {
  activeDeepSitePayPerMinute,
  gloryAmount,
  ownRaceGlory,
  readDeepMap,
  type NativeFactStore,
  type RaceBoard,
} from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { useAspectBoard } from "../aspect/aspect-page";
import { readDeepSitePays } from "../deep/deep-site-faces";
import { useFrontierRealm } from "../frontier-home";

export type HudGloryState = {
  glory: number;
  earningPerMin: number;
  active: boolean;
};

const DEEP_GLORY_MODELS = [...DEEP_PAYOUT_MODELS, "DeepDay", "TileOccupancy", "RaceRules", "BaneRules"] as const;

export function useHudGlory(): HudGloryState | null {
  const homeId = useFrontierRealm()?.entity_id ?? null;
  const now = useCurrentDefaultTick();
  const board = useAspectBoard().known?.race;
  const select = useCallback(
    (store: NativeFactStore) => readHudGlory(board, store, configManager.getActiveGameId(), homeId, now),
    [board, homeId, now],
  );
  return useNativeSelection(DEEP_GLORY_MODELS, select);
}

export function readHudGlory(
  board: RaceBoard | null | undefined,
  store: NativeFactStore,
  gameId: number,
  home: bigint | null,
  now: number,
): HudGloryState | null {
  if (!board || home === null) return null;
  const glory = ownRaceGlory(board);
  if (glory === null) return null;
  const earningPerMin = readActiveGloryPerMinute(store, gameId, home, now);
  return { glory, earningPerMin, active: earningPerMin > 0 };
}

export function showHudGlory(state: HudGloryState | null | undefined): state is HudGloryState {
  return Boolean(state && (state.glory > 0 || state.active));
}

export function hudGloryTip(state: HudGloryState): string {
  return state.active ? HUD_GLORY_WORDS.earningTip(state.glory, state.earningPerMin) : HUD_GLORY_WORDS.tip(state.glory);
}

export function readActiveGloryPerMinute(
  store: NativeFactStore,
  gameId: number,
  home: bigint,
  timestamp: number,
): number {
  const map = readDeepMap(store, timestamp, gameId);
  if (!("sites" in map)) return 0;
  let scaledPerMin = 0n;
  for (const site of map.sites) {
    if (!site.settled || site.buildingPay <= 0 || site.garrisons.length === 0) continue;
    if (!readDeepSitePays(store, gameId, site.kind)?.includes("glory")) continue;
    const pool = BigInt(site.buildingPay) * RESOURCE_PRECISION_BIGINT;
    scaledPerMin += activeDeepSitePayPerMinute(store, gameId, site, home, pool, timestamp);
  }
  return gloryAmount(scaledPerMin);
}
