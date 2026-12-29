import { useEffect, useRef } from "react";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { words } from "@/ui/design-system/kit/words";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { openPlace } from "@/play/navigation/open-place";
import { requestLayerView } from "@/three/scenes/worldmap-layer-request";
import type { IconMeaning } from "@/ui/design-system/icon";
import {
  armyInLayer,
  DEEP_DEPTH,
  ETHEREAL_LAYERS,
  insideExpeditionRegion,
  journeyDistance,
  tileFactsToTile,
  type EtherealLayer,
  type ExpeditionRules,
  Position,
  expeditionDepth,
  hasSharedDeep,
  getBlockTimestamp,
  reachableDepth,
  realmPlaceInLayer,
} from "@bibliothecadao/eternum";
import { deepViewFor, isDeepTile, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";

import { layerName } from "@bibliothecadao/types";

import { reachMark } from "../depth-art";

/** A layer the map shows: the day's surface, the world (0), or an Ethereal layer below it. */
export type MapLayer = 0 | EtherealLayer | "deep";

/** The layers a realm can look into, the one the map shows, and the way to each. */
export type MapLayers = {
  /** The world, then each Ethereal layer the realm has researched, in order down. */
  layers: readonly MapLayer[];
  shown: MapLayer;
  go: (layer: MapLayer) => void;
};

const LAYER_MODELS = ["RealmResearch", "Structure", "DeepRules", "DeepDay", "HomeAspect"] as const;
export const DEEP_LAYER_TIERS: readonly EtherealLayer[] = ETHEREAL_LAYERS;
const DEEP_TIER: EtherealLayer = 3;

export const layerLockLine = (tier: EtherealLayer) => words.spire.lockedAt(tier);

export const deepLockLine = (store: Parameters<typeof reachableDepth>[0], realm: NativeRows["Structure"]) =>
  (reachableDepth(store, realm.game_id, realm.entity_id) ?? 0) < DEEP_TIER ? layerLockLine(DEEP_TIER) : null;

export const realmLayers = (
  store: Parameters<typeof reachableDepth>[0] & Parameters<typeof hasSharedDeep>[0],
  realm: NativeRows["Structure"],
): MapLayer[] => {
  const deepest = reachableDepth(store, realm.game_id, realm.entity_id) ?? 0;
  const sharedDeep = hasSharedDeep(store, realm.game_id);
  return [
    0,
    ...Array.from(
      { length: deepest },
      (_, index): MapLayer => (index === 2 && sharedDeep ? "deep" : ((index + 1) as EtherealLayer)),
    ),
  ];
};

type MapHex = { col: number; row: number };

function layerDestination(
  store: NativeFactStore,
  rules: ExpeditionRules,
  realm: NativeRows["Structure"],
  player: NativeRows["Structure"] | null,
  layer: MapLayer,
  last: MapHex | undefined,
): MapHex | null {
  const army = player && armyInLayer(store, player, rules, layer === "deep" ? DEEP_DEPTH : layer);
  if (army) return army;
  const site =
    layer === "deep"
      ? deepViewFor(store, realm.game_id, player?.entity_id ?? null, rules.spacing)
      : realmPlaceInLayer(store, realm, layer, getBlockTimestamp().currentBlockTimestamp);
  if (!site) return null;
  if (last && insideExpeditionRegion(rules, site, { ...last, alt: false })) return last;
  let nearest = site;
  let distance = Infinity;
  for (const tile of store.inGame("TileOpt", realm.game_id)) {
    if (!insideExpeditionRegion(rules, site, tile) || !tileFactsToTile(tile, tile, undefined)?.biome) continue;
    const steps = journeyDistance({ x: site.col, y: site.row }, { x: tile.col, y: tile.row });
    if (steps < distance) {
      nearest = { col: tile.col, row: tile.row };
      distance = steps;
      if (!steps) break;
    }
  }
  return nearest;
}

export const useMapLayers = (
  rules: ExpeditionRules,
  realm: NativeRows["Structure"] | null,
  player: NativeRows["Structure"] | null,
): MapLayers | null => {
  const facts = useNativeFacts(LAYER_MODELS);
  const camera = useUIStore((state) => state.cameraTargetHex);
  const { isMapView } = useQuery();
  const looks = useRef(new Map<MapLayer, MapHex>());
  useEffect(() => {
    looks.current.clear();
  }, [facts.store, realm?.entity_id]);
  const deep = realm && facts.store.get("DeepRules", { game_id: realm.game_id });
  const shown =
    isMapView && camera
      ? deep && isDeepTile(rules.spacing, deep, { ...camera, alt: false })
        ? "deep"
        : (expeditionDepth(rules, { y: camera.row }) as MapLayer)
      : 0;
  useEffect(() => {
    if (isMapView && camera) looks.current.set(shown, camera);
  }, [camera, isMapView, facts.store, realm?.entity_id, shown]);
  if (!realm) return null;
  return {
    layers: realmLayers(facts.store, realm),
    shown,
    go: (layer) => {
      const to = layerDestination(facts.store, rules, realm, player, layer, looks.current.get(layer));
      if (!to) return;
      if (isMapView) requestLayerView(to);
      else openPlace("map", Position.fromContract({ x: to.col, y: to.row }));
    },
  };
};

export const layerWord = (layer: MapLayer): string => layerName(layer === "deep" ? 3 : layer);

export const layerMark = (layer: MapLayer): IconMeaning =>
  layer === 0 ? "map" : reachMark(layer === "deep" ? 3 : layer);

export const selectLayer = ({ shown, go }: MapLayers, layer: MapLayer, chosen: () => void = () => {}) => {
  if (layer !== shown) go(layer);
  chosen();
};

export const unlockedLayerForTier = (mapLayers: MapLayers | null, tier: EtherealLayer): MapLayer | null => {
  if (!mapLayers) return null;
  if (tier === 3) {
    if (mapLayers.layers.includes("deep")) return "deep";
    if (mapLayers.layers.includes(3)) return 3;
    return null;
  }
  return mapLayers.layers.includes(tier) ? tier : null;
};
