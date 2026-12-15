import { StructureType } from "@bibliothecadao/types";
import { nativeBlitzMapConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { GAME_FAMILIES } from "../../../../config/source/common/native-preset-modes";
import { blitzMap } from "../../../../config/source/blitz/map";
import type { NativeFactStore } from "../client/native-fact-store";
import { mapCenter } from "./map-center";
import { journeyDistance } from "./travel";
import { divideByPrecision } from "./utils";

type MapTile = { col: number; row: number };
export type BlitzMapBounds = { center: MapTile; steps: number };

export const BLITZ_SEATS = blitzMap.realms.length;

export const blitzMapBounds = (store: Pick<NativeFactStore, "get">, gameId: number): BlitzMapBounds | null => {
  const game = store.get("GameRegistry", { game_id: gameId });
  const rules = store.get("SliceRules", { game_id: gameId });
  if (!game || !rules || game.family !== GAME_FAMILIES.blitz) return null;
  const center = mapCenter(rules.map_center_offset);
  return { center: { col: center, row: center }, steps: nativeBlitzMapConstants.EDGE_STEPS };
};

export const insideBlitzMap = ({ center, steps }: BlitzMapBounds, tile: MapTile): boolean =>
  journeyDistance({ x: center.col, y: center.row }, { x: tile.col, y: tile.row }) <= steps;

export const campSettlingLabor = (store: Pick<NativeFactStore, "inGame">, gameId: number, player: bigint): number =>
  divideByPrecision(Number(nativeBlitzMapConstants.SETTLE_LABOR)) *
  [...store.inGame("Structure", gameId)].filter(
    ({ owner, base }) => owner === player && base.category === StructureType.Realm,
  ).length;
