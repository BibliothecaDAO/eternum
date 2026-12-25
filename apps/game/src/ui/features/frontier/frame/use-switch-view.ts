import { gameLayers } from "@/three/game-ui/game-layers";
import { useHudFrame, type HudFrame } from "@/ui/layouts/hud-for";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { EtherealLayer } from "@bibliothecadao/eternum";
import { useCallback, useEffect, useState } from "react";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { FARM } from "../build/wheat-need";
import { usePartShown } from "../opening/opening-context";
import {
  DEEP_LAYER_TIERS,
  layerLockLine,
  layerMark,
  layerWord,
  type MapLayer,
  type MapLayers,
  selectLayer,
  unlockedLayerForTier,
} from "../hud/map-layers";
import type { LayerView, PlaceSwitchView } from "./places";

export type LayerKey = "surface" | EtherealLayer;

const MAP_PLACES = {
  frontier: { word: layerWord(0), depths: DEEP_LAYER_TIERS },
  blitz: { word: words.world, depths: [] },
} as const satisfies Record<HudFrame, { word: string; depths: readonly EtherealLayer[] }>;

export type PlaceSwitchProps = {
  isMapView: boolean;
  canOpenRealm?: boolean;
  layers: MapLayers | null;
  onGoRealm: () => void;
  onGoSurface: () => void;
  onSwitch?: () => void;
};

export const placeLines = (armies: readonly { ethereal?: EtherealLayer }[]): Partial<Record<LayerKey, string>> => {
  const on = (layer: EtherealLayer | undefined) =>
    words.armiesHere(armies.filter((army) => army.ethereal === layer).length);
  return { surface: on(undefined), 1: on(1), 2: on(2), 3: on(3) };
};

export type LayerEntry = {
  key: LayerKey;
  label: string;
  mark: IconMeaning;
  depth?: EtherealLayer;
  selected: boolean;
  locked: boolean;
  line?: string;
  choose: () => void;
};

export const shownLayerKey = (layers: MapLayers | null): LayerKey =>
  !layers || layers.shown === 0 ? "surface" : layers.shown === "deep" ? 3 : layers.shown;

export const layerEntries = (
  { isMapView, layers, onGoSurface, onSwitch }: PlaceSwitchProps,
  frame: HudFrame,
): LayerEntry[] => {
  const shownKey = shownLayerKey(layers);
  const chooseDepth = (target: MapLayer) => {
    if (!layers) return;
    if (!isMapView) {
      layers.go(target);
      onSwitch?.();
    } else {
      selectLayer(layers, target, onSwitch);
    }
  };
  const depths = MAP_PLACES[frame].depths.map((tier): LayerEntry => {
    const unlocked = unlockedLayerForTier(layers, tier);
    const layer: MapLayer = unlocked ?? (tier === 3 ? "deep" : tier);
    const locked = unlocked === null;
    return {
      key: tier,
      label: layerWord(layer),
      mark: layerMark(layer),
      depth: tier,
      selected: isMapView && !locked && shownKey === tier,
      locked,
      line: locked ? layerLockLine(tier) : undefined,
      choose: () => {
        if (unlocked !== null) chooseDepth(unlocked);
      },
    };
  });
  return [
    {
      key: "surface",
      label: MAP_PLACES[frame].word,
      mark: layerMark(0),
      selected: isMapView && shownKey === "surface",
      locked: false,
      choose: onGoSurface,
    },
    ...depths,
  ];
};

const pillMiddle = (): number => {
  const pill = document.querySelector("[data-place-pill]")?.getBoundingClientRect();
  return pill ? (pill.left + pill.width / 2) / gameLayers.scale : 0;
};

interface SwitchInput extends PlaceSwitchProps {
  realmIcon: IconMeaning;
  lines?: Partial<Record<LayerKey, string>>;
  surfaceOpen: boolean;
}

const useRealmCall = (): string | undefined =>
  useUIStore(
    ({ castleUpgrade, wantedBuild }) => castleUpgrade ?? (wantedBuild === FARM ? words.opening.buildAFarm : undefined),
  );

interface SwitchViews {
  switcher: PlaceSwitchView;
  layers: { middle: number; entries: readonly LayerView[] } | null;
  close: () => void;
}

export const useSwitchView = (input: SwitchInput): SwitchViews => {
  const { isMapView, canOpenRealm, layers, lines, realmIcon, surfaceOpen, onGoRealm } = input;
  const [opened, setOpened] = useState<{ middle: number; onMap: boolean } | null>(null);
  const open = opened !== null && opened.onMap === isMapView;
  const depthsShown = usePartShown("depth-tabs");
  const entries = layerEntries(input, useHudFrame()).filter(({ depth }) => depth === undefined || depthsShown);
  const shownKey = shownLayerKey(layers);
  const shown = entries.find(({ key }) => key === shownKey) ?? entries[0]!;
  const single = entries.length === 1;
  const call = useRealmCall();
  const close = useCallback(() => setOpened(null), []);
  useEffect(() => {
    window.addEventListener("resize", close);
    return () => window.removeEventListener("resize", close);
  }, [close]);
  return {
    switcher: {
      realm: {
        icon: realmIcon,
        count: call === undefined ? undefined : { value: "1", label: call, good: true },
        current: !isMapView && !surfaceOpen,
        open:
          canOpenRealm === false
            ? undefined
            : () => {
                close();
                onGoRealm();
              },
      },
      layer: {
        icon: shown.mark,
        label: shown.label,
        current: isMapView && !surfaceOpen,
        open,
        single,
        press: single ? shown.choose : () => setOpened(open ? null : { middle: pillMiddle(), onMap: isMapView }),
      },
    },
    layers: open
      ? {
          middle: opened.middle,
          entries: entries.map(({ key, label, mark, depth, selected, locked, line, choose }) => ({
            key: String(key),
            label,
            icon: mark,
            depth,
            selected,
            locked,
            line: locked ? line : lines?.[key],
            choose,
          })),
        }
      : null,
    close,
  };
};
