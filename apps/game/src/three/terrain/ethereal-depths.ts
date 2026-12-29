import { TileOccupier } from "@bibliothecadao/types";
import {
  expeditionDepth,
  isInTheDark,
  isEtherealTile,
  type EtherealLayer,
  type ExpeditionRules,
} from "@bibliothecadao/eternum";

export type EtherealSurface = "ethereal" | EtherealLayer | "deep" | "dark";

export const DEEP_SURFACE_CODE = 4;
export const surfaceCode = (surface: EtherealSurface | undefined): number =>
  surface === "deep" ? DEEP_SURFACE_CODE : typeof surface === "number" ? surface : 0;

export function darkGroundAt(
  rules: Pick<ExpeditionRules, "spacing"> | null,
  hex: { col: number; row: number },
  biome: number | undefined,
) {
  if (!rules || !isInTheDark(rules, hex)) return;
  return biome ? "open" : "covered";
}

/** Frontier's contract row selects its depth; Eternum's alternate layer and surface Spires retain their basalt. */
export function etherealSurfaceAt(
  rules: ExpeditionRules | null,
  hex: { col: number; row: number; alt: boolean },
  tile: { biome: number; occupierType: number } | undefined,
): EtherealSurface | undefined {
  if (!hex.alt && darkGroundAt(rules, hex, tile?.biome) === "covered") return "dark";
  if (!isEtherealTile(rules, hex)) return tile?.occupierType === TileOccupier.Spire ? "ethereal" : undefined;
  if (hex.alt || !rules) return "ethereal";
  const depth = expeditionDepth(rules, { y: hex.row });
  if (depth !== 1 && depth !== 2 && depth !== 3) throw new Error(`Invalid Ethereal depth: ${depth}`);
  return depth;
}
