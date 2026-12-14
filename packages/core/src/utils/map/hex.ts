/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */

/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
/**
 * Hexagonal coordinate system implementation
 * Based on https://www.redblobgames.com/grids/hexagons/
 */
import { TileOccupier } from "@bibliothecadao/types";

type TileOccupantKind =
  | "none"
  | "structure"
  | "reserved-hyperstructure"
  | "army"
  | "chest"
  | "spire"
  | "usable-site"
  | "dormant-spire"
  | "deep-site"
  | "supply-post"
  | "empty-realm";

/** What stands on a tile, for every occupier the contract names: a new id does not compile until it is placed here. */
const TILE_OCCUPANT_KINDS: Record<TileOccupier, TileOccupantKind> = {
  [TileOccupier.None]: "none",
  [TileOccupier.RealmRegularLevel1]: "structure",
  [TileOccupier.RealmRegularLevel2]: "structure",
  [TileOccupier.RealmRegularLevel3]: "structure",
  [TileOccupier.RealmRegularLevel4]: "structure",
  [TileOccupier.RealmWonderLevel1]: "structure",
  [TileOccupier.RealmWonderLevel2]: "structure",
  [TileOccupier.RealmWonderLevel3]: "structure",
  [TileOccupier.RealmWonderLevel4]: "structure",
  [TileOccupier.Hyperstructure]: "structure",
  [TileOccupier.Mine]: "structure",
  [TileOccupier.Village]: "structure",
  [TileOccupier.Bank]: "structure",
  [TileOccupier.ExplorerKnightT1]: "army",
  [TileOccupier.ExplorerKnightT2]: "army",
  [TileOccupier.ExplorerKnightT3]: "army",
  [TileOccupier.ExplorerPaladinT1]: "army",
  [TileOccupier.ExplorerPaladinT2]: "army",
  [TileOccupier.ExplorerPaladinT3]: "army",
  [TileOccupier.ExplorerArcherT1]: "army",
  [TileOccupier.ExplorerArcherT2]: "army",
  [TileOccupier.ExplorerArcherT3]: "army",
  [TileOccupier.Chest]: "chest",
  [TileOccupier.Spire]: "spire",
  [TileOccupier.Camp]: "structure",
  [TileOccupier.ReservedHyperstructure]: "reserved-hyperstructure",
  [TileOccupier.Shrine]: "usable-site",
  [TileOccupier.Well]: "usable-site",
  [TileOccupier.Rift]: "structure",
  [TileOccupier.Ruin]: "structure",
  [TileOccupier.Beasts]: "structure",
  [TileOccupier.DeepSite]: "deep-site",
  [TileOccupier.DormantSpire]: "dormant-spire",
  [TileOccupier.SupplyPost]: "supply-post",
  [TileOccupier.EmptyRealm]: "empty-realm",
};

const tileOccupantKind = (tileOccupier: number): TileOccupantKind | undefined =>
  TILE_OCCUPANT_KINDS[tileOccupier as TileOccupier];

/** A structure tile, counting a hyperstructure site reserved before it is built. */
export const isTileOccupierStructure = (tileOccupier: TileOccupier) => {
  const kind = tileOccupantKind(tileOccupier);
  return kind === "structure" || kind === "reserved-hyperstructure";
};

export const isTileOccupierArmy = (tileOccupier: number) => tileOccupantKind(tileOccupier) === "army";

/** A shrine, a well or a dormant spire: a tile object with no Structure, which no army may enter. */
export const isTileOccupierMapSite = (tileOccupier: number) => {
  const kind = tileOccupantKind(tileOccupier);
  return (
    kind === "usable-site" ||
    kind === "dormant-spire" ||
    kind === "deep-site" ||
    kind === "supply-post" ||
    kind === "empty-realm"
  );
};

export const isTileOccupierUsableSite = (tileOccupier: number) => tileOccupantKind(tileOccupier) === "usable-site";

export const isTileOccupierReservedHyperstructure = (tileOccupier: TileOccupier) => {
  return tileOccupantKind(tileOccupier) === "reserved-hyperstructure";
};

export const hasTileOccupier = (tileOccupier: number | null | undefined) => {
  return Number(tileOccupier ?? TileOccupier.None) !== TileOccupier.None;
};
