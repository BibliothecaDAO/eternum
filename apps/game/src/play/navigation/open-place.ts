import type { MapSelectionIntent } from "@/hooks/store/map-selection";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { traceFlightMark } from "@/three/flight-trace";
import { getActiveGameStore } from "@/sync/active-game-client";
import { changeAddress } from "@/utils/page-layers";
import { configManager, getBlockTimestamp, readExpeditionRules, mapDay, type Position } from "@bibliothecadao/eternum";

import { buildPlayHref, mapRouteHex, parsePlayRoute, type PlayScene } from "./play-route";

export function openPlace(scene: PlayScene, position: Position, opened: () => void = () => {}): void {
  const route = parsePlayRoute(window.location);
  if (!route) throw new Error(`Cannot open a place outside a game route: ${window.location.pathname}`);
  const ui = useUIStore.getState();
  ui.setShowBlankOverlay(false);
  ui.setPreviewBuilding(null);
  const href = buildPlayHref({ ...route, scene, ...mapRouteHex(position) });
  traceFlightMark(`navigate ${href}`);
  changeAddress(href, () => {
    window.dispatchEvent(new Event("urlChanged"));
    traceFlightMark("urlChanged listeners done");
    opened();
  });
}

/**
 * Opens the world map on a position with what the link names selected there: the tile itself ("tile"), the structure
 * or army standing on it, or nothing (the camera alone). The map clears its selection as it moves, so the link's
 * selection is made once it has.
 */
export function openOnMap(position: Position, select: "tile" | MapSelectionIntent): void {
  const { x, y } = position.getContract();
  openPlace("map", position, () =>
    useUIStore.getState().selectOnMap(select === "tile" ? { kind: "hex", hex: { col: x, row: y } } : select),
  );
}

/**
 * A link to where something happened at `seconds` (chain time), opened by `open`, or none: Frontier builds its map
 * again each day, so a place from a day that has closed names nothing on today's map, and following it sends the
 * player somewhere wrong. Today is the map's own, read on the block clock its sites are placed by. Another mode keeps
 * one map all game, and its links stand. Checked again on the press, in case the day closed under an open row.
 */
export function linkFrom(seconds: number, open: () => void): (() => void) | null {
  if (!isOnTodaysMap(seconds)) return null;
  return () => {
    if (isOnTodaysMap(seconds)) open();
  };
}

export const isOnTodaysMap = (seconds: number): boolean => {
  const store = getActiveGameStore();
  const rules = store && readExpeditionRules(store, configManager.getActiveGameId());
  return !rules || mapDay(rules, seconds)?.index === mapDay(rules, getBlockTimestamp().currentBlockTimestamp)?.index;
};
