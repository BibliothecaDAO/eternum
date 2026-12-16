import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useCallback } from "react";
import { words } from "@/ui/design-system/kit/words";
import { configManager, DEEP_PAYOUT_MODELS } from "@bibliothecadao/eternum";
import {
  activeDeepSitePayPerMinute,
  gloryAmount,
  ownHeldGlory,
  readDeepMap,
  readGloryWonToday,
  type NativeFactStore,
  type RaceBoard,
} from "@bibliothecadao/eternum/game-client";
import { RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { useAspectBoard } from "../aspect/aspect-page";
import { readDeepSitePays } from "../deep/deep-site-faces";
import { useFrontierRealm } from "../frontier-home";

export type HudGloryState = {
  glory: number;
  earningPerMin: number;
  active: boolean;
};

const DEEP_GLORY_MODELS = [
  ...DEEP_PAYOUT_MODELS,
  "DeepDay",
  "TileOccupancy",
  "RaceRules",
  "BaneRules",
  "GloryDay",
] as const;

const GLORY_DAILY_LINE = BigInt(release.definition.economy.glory.Some.daily_line) * RESOURCE_PRECISION_BIGINT;

export function useHudGlory(): HudGloryState | null {
  const homeId = useFrontierRealm()?.entity_id ?? null;
  const board = useAspectBoard().known?.race;
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) =>
      readHudGlory(board, store, configManager.getActiveGameId(), homeId, defaultTick),
    [board, homeId],
  );
  return useTickSelection(DEEP_GLORY_MODELS, select);
}

export function readHudGlory(
  board: RaceBoard | null | undefined,
  store: NativeFactStore,
  gameId: number,
  home: bigint | null,
  now: number,
): HudGloryState | null {
  if (!board || home === null) return null;
  const glory = ownHeldGlory(board);
  if (glory === null) return null;
  const earningPerMin = readActiveGloryPerMinute(store, gameId, home, now);
  return { glory, earningPerMin, active: earningPerMin > 0 };
}

export function showHudGlory(state: HudGloryState | null | undefined): state is HudGloryState {
  return Boolean(state && (state.glory > 0 || state.active));
}

export function hudGloryTip(state: HudGloryState): string {
  return state.active ? words.hudGlory.earningTip(state.glory, state.earningPerMin) : words.hudGlory.tip(state.glory);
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
  const wonToday = readGloryWonToday(store, gameId, home, timestamp);
  if (wonToday.known === undefined) return 0;
  return gloryAmount(wonToday.known >= GLORY_DAILY_LINE ? scaledPerMin / 2n : scaledPerMin);
}
