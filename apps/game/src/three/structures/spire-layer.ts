import { LAYER_PLACES, layerName, type LayerPlace, type MapLayer } from "@bibliothecadao/types";

const SPIRE_LAYER_DEPTHS = [0, 1, 2] as const satisfies readonly Exclude<MapLayer, 3>[];
type SpireLayerDepth = (typeof SPIRE_LAYER_DEPTHS)[number];
export type SpireLayerVariant = "surface" | Exclude<LayerPlace, "deep">;

function variantOfDepth(depth: SpireLayerDepth): SpireLayerVariant {
  const place = LAYER_PLACES[depth];
  return place === null ? "surface" : (place as Exclude<LayerPlace, "deep">);
}

export const SPIRE_LAYER_VARIANTS: readonly SpireLayerVariant[] = SPIRE_LAYER_DEPTHS.map(variantOfDepth);

const DEPTH_BY_VARIANT = Object.fromEntries(
  SPIRE_LAYER_DEPTHS.map((depth) => [variantOfDepth(depth), depth]),
) as Readonly<Record<SpireLayerVariant, SpireLayerDepth>>;

export function spireLayerLabel(layer: SpireLayerVariant): string {
  return layerName(DEPTH_BY_VARIANT[layer]);
}

export function spireLayerForDepth(depth: number): SpireLayerVariant | null {
  if (!(depth in LAYER_PLACES)) return null;
  const place = LAYER_PLACES[depth as MapLayer];
  if (place === "deep") return null;
  return place ?? "surface";
}
