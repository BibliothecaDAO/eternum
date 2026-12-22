import { structureMeaning } from "@/ui/design-system/domain-icon-meaning";
import { gateMarkerKey, type MinimapMarker } from "./minimap-markers";
import { MAP_SITES } from "@/config/map-sites";
import { mapSite } from "@/ui/features/frontier/sites/map-site-plan";
import { latticeHexAt, latticeHexBoundsForWorldRect, latticeToWorld } from "@/three/utils/hex-lattice";
import { fromRenderHex, worldOrigin } from "@/three/world-origin";
import { WORLDMAP_CAMERA_ZOOM } from "@/three/scenes/worldmap-camera-view-profile";
import { type CameraView, type GroundPoint } from "@/three/scenes/worldmap-camera-view";
import { FELT_CENTER } from "@/ui/config";
import {
  getExplorerInfoFromTileOccupier,
  getStructureInfoFromTileOccupier,
  hasTileOccupier,
  isTileOccupierStructure,
  Position,
} from "@bibliothecadao/eternum";
import { HexPosition, TileOccupier, type GameModeName } from "@bibliothecadao/types";
import {
  projectionChangesForLayer,
  type StructureSpatialProjectionChange,
  type StructureSpatialRenderable,
  type TileSpatialProjectionChange,
  type TileSpatialRenderable,
  type WorldSpatialHex,
  type WorldSpatialProjection,
} from "@bibliothecadao/eternum/game-sync";

export interface MinimapTile {
  col: number;
  row: number;
  biome?: number;
  occupier_id?: string;
  occupier_type?: number;
  occupier_is_structure?: boolean;
}

const normalizeMinimapTile = (tile: MinimapTile): MinimapTile => ({
  col: Number(tile.col),
  row: Number(tile.row),
  biome: tile.biome !== undefined ? Number(tile.biome) : undefined,
  occupier_id: normalizeEntityId(tile.occupier_id) ?? undefined,
  occupier_type: tile.occupier_type !== undefined ? Number(tile.occupier_type) : undefined,
  occupier_is_structure: Boolean(tile.occupier_is_structure),
});
const readMinimapTiles = (
  projection: Pick<WorldSpatialProjection, "getTiles" | "getStructures">,
  alt: boolean,
): MinimapTile[] => {
  const tiles = new Map(projection.getTiles(alt).map((tile) => [hexKey(tile.hexCoords), tile]));
  const structures = new Map(
    projection
      .getStructures(alt)
      .filter(isMarkedStructure)
      .map((structure) => [hexKey(structure.hexCoords), structure]),
  );
  return [...new Set([...tiles.keys(), ...structures.keys()])].map((key) => {
    const tile = tiles.get(key);
    const structure = structures.get(key);
    return minimapTileOf((tile ?? structure)!.hexCoords, tile, structure);
  });
};

export const followMinimapTiles = (
  projection: Pick<
    WorldSpatialProjection,
    "getTiles" | "getStructures" | "getTileAtHex" | "getStructuresAtHex" | "subscribeTiles" | "subscribeStructures"
  >,
  alt: boolean,
  publish: (tiles: MinimapTile[]) => void,
): (() => void) => {
  const tilesByHex = new Map(readMinimapTiles(projection, alt).map((tile) => [hexKey(tile), tile]));
  const readHexes = (changes: readonly (TileSpatialProjectionChange | StructureSpatialProjectionChange)[]) => {
    const hexes = projectionChangesForLayer(changes, alt).flatMap((change) =>
      [change.previous?.hexCoords, change.current?.hexCoords].filter((hex) => hex !== undefined),
    );
    if (hexes.length === 0) return;
    for (const hex of hexes) {
      const tile = readMinimapTileAt(projection, hex);
      if (tile) tilesByHex.set(hexKey(hex), tile);
      else tilesByHex.delete(hexKey(hex));
    }
    publish([...tilesByHex.values()]);
  };
  publish([...tilesByHex.values()]);
  const stopTiles = projection.subscribeTiles(readHexes);
  const stopStructures = projection.subscribeStructures(readHexes);
  return () => {
    stopTiles();
    stopStructures();
  };
};

const readMinimapTileAt = (
  projection: Pick<WorldSpatialProjection, "getTileAtHex" | "getStructuresAtHex">,
  hex: WorldSpatialHex,
): MinimapTile | undefined => {
  const tile = projection.getTileAtHex(hex);
  const structure = projection.getStructuresAtHex(hex).findLast(isMarkedStructure);
  return tile || structure ? minimapTileOf(hex, tile, structure) : undefined;
};

const hexKey = (hex: { col: number; row: number }) => `${hex.col}:${hex.row}`;

const isMarkedStructure = (structure: StructureSpatialRenderable) => !structure.clearedSite;

const minimapTileOf = (
  hex: { col: number; row: number },
  tile: TileSpatialRenderable | undefined,
  structure: StructureSpatialRenderable | undefined,
): MinimapTile =>
  normalizeMinimapTile({
    col: hex.col,
    row: hex.row,
    biome: tile?.biome,
    occupier_id: (structure ? structure.entityId : tile?.occupierId)?.toString(),
    occupier_type: structure ? structure.occupierType : tile?.occupierType,
    occupier_is_structure: structure ? true : tile?.occupierIsStructure,
  });

const normalizeEntityId = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  const raw = typeof value === "string" ? value.trim() : String(value);
  if (!raw) return null;
  try {
    const parsed = BigInt(raw);
    if (parsed === 0n) return null;
    return parsed.toString();
  } catch {
    return raw === "0" ? null : raw;
  }
};

export const HEX_SIZE = 7;
const TILE_WINDOW_STEP = HEX_SIZE * 8;
const MINIMAP_SCALE_REFERENCE = 1.4;
export const offsetToPixel = (col: number, row: number, origin: HexPosition = worldOrigin()) => {
  const { x, z } = latticeToWorld(col - origin.col, row - origin.row);
  return { x: x * HEX_SIZE, y: z * HEX_SIZE };
};

const pixelToOffset = (x: number, y: number) => {
  const render = latticeHexAt(x / HEX_SIZE, y / HEX_SIZE);
  return fromRenderHex(render.col, render.row);
};

const hexCorners = (center: { x: number; y: number }) => {
  const corners: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    corners.push({
      x: center.x + HEX_SIZE * Math.cos(angle),
      y: center.y + HEX_SIZE * Math.sin(angle),
    });
  }
  return corners;
};

export const getOccupierColor = (tile: MinimapTile) => {
  const type = tile.occupier_type ?? 0;
  if (!hasTileOccupier(type)) return null;
  if (type === TileOccupier.Spire) return "#67e8f9";
  const isStructure = isTileOccupierStructure(type);
  return isStructure ? "#22d3ee" : "#f97316";
};

export type DrawnTile = { tile: MinimapTile; pixel: { x: number; y: number }; points: string };

export const tilesInWindow = (tiles: readonly MinimapTile[], origin: HexPosition, window: TileWindow): DrawnTile[] => {
  const center = FELT_CENTER();
  const lattice = latticeHexBoundsForWorldRect({
    minX: window.minX / HEX_SIZE,
    minZ: window.minY / HEX_SIZE,
    maxX: window.maxX / HEX_SIZE,
    maxZ: window.maxY / HEX_SIZE,
  });
  const { col: minCol, row: minRow } = fromRenderHex(lattice.minCol - 1, lattice.minRow - 1);
  const { col: maxCol, row: maxRow } = fromRenderHex(lattice.maxCol + 1, lattice.maxRow + 1);
  const drawn: DrawnTile[] = [];
  for (const tile of tiles) {
    const col = tile.col - center;
    const row = tile.row - center;
    if (col < minCol || col > maxCol || row < minRow || row > maxRow) continue;
    const pixel = offsetToPixel(col, row, origin);
    const corners = hexCorners(pixel);
    const xs = corners.map((corner) => corner.x);
    const ys = corners.map((corner) => corner.y);
    if (Math.max(...xs) < window.minX || Math.min(...xs) > window.maxX) continue;
    if (Math.max(...ys) < window.minY || Math.min(...ys) > window.maxY) continue;
    drawn.push({ tile, pixel, points: corners.map((corner) => `${corner.x},${corner.y}`).join(" ") });
  }
  return drawn;
};

export const tilesMiddle = (tiles: readonly MinimapTile[], origin: HexPosition) => {
  if (tiles.length === 0) return { x: 0, y: 0 };
  const center = FELT_CENTER();
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const tile of tiles) {
    const { x, y } = offsetToPixel(tile.col - center, tile.row - center, origin);
    box.minX = Math.min(box.minX, x);
    box.maxX = Math.max(box.maxX, x);
    box.minY = Math.min(box.minY, y);
    box.maxY = Math.max(box.maxY, y);
  }
  return { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
};
const SITE_MEANINGS: Partial<Record<number, MinimapMarker["name"]>> = {
  [TileOccupier.Spire]: "spire",
  [TileOccupier.DormantSpire]: "spire",
  [TileOccupier.Chest]: "chest",
  [TileOccupier.SupplyPost]: "camp",
  ...Object.fromEntries(MAP_SITES.map((site) => [site.occupier, mapSite(site.kind).icon])),
};
export const resolveTileMarker = (
  tile: MinimapTile,
  markers: ReadonlyMap<string, MinimapMarker>,
  mode: GameModeName,
): MinimapMarker | null => {
  const type = tile.occupier_type ?? 0;
  if (!hasTileOccupier(type)) return markers.get(gateMarkerKey(tile.col, tile.row)) ?? null;
  const id = tile.occupier_id ?? "";
  const known = id && id !== "0" ? markers.get(id) : undefined;
  if (known) return known;
  const site = SITE_MEANINGS[type];
  if (site) return { name: site, owner: "nobody" };
  const structure = getStructureInfoFromTileOccupier(type);
  if (structure) return { name: structureMeaning(structure.type, mode), owner: "nobody" };
  if (getExplorerInfoFromTileOccupier(type)) return { name: "map-army", owner: "nobody" };
  return null;
};
export type MinimapLook = "classic" | "badges";
export const LOOKS: Record<MinimapLook, { zoom: number; closest: number; terrainOpacity: number }> = {
  classic: { zoom: 1, closest: 4, terrainOpacity: 0.92 },
  badges: { zoom: 1.75, closest: 3.5, terrainOpacity: 0.5 },
};

export type Framing = { x: number; y: number; scale: number };
export const groundToPixel = (point: GroundPoint) => ({ x: point.x * HEX_SIZE, y: point.z * HEX_SIZE });

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const scaleAt = (distance: number, look: MinimapLook) => {
  const { zoom, closest } = LOOKS[look];
  return clamp(
    ((MINIMAP_SCALE_REFERENCE * WORLDMAP_CAMERA_ZOOM.defaultDistance) / distance) * zoom,
    0.4 * zoom,
    closest,
  );
};
export const framingFor = (view: CameraView, look: MinimapLook): Framing => ({
  ...groundToPixel(view.target),
  scale: scaleAt(view.distance, look),
});
export const boxOf = (framing: Framing, viewport: { width: number; height: number }) => {
  const width = viewport.width / framing.scale;
  const height = viewport.height / framing.scale;
  return { minX: framing.x - width / 2, minY: framing.y - height / 2, width, height };
};
export type TileWindow = { minX: number; minY: number; maxX: number; maxY: number };
export const windowAround = (box: { minX: number; minY: number; width: number; height: number }): TileWindow => ({
  minX: Math.floor((box.minX - box.width / 2) / TILE_WINDOW_STEP) * TILE_WINDOW_STEP - HEX_SIZE,
  minY: Math.floor((box.minY - box.height / 2) / TILE_WINDOW_STEP) * TILE_WINDOW_STEP - HEX_SIZE,
  maxX: Math.ceil((box.minX + box.width * 1.5) / TILE_WINDOW_STEP) * TILE_WINDOW_STEP + HEX_SIZE,
  maxY: Math.ceil((box.minY + box.height * 1.5) / TILE_WINDOW_STEP) * TILE_WINDOW_STEP + HEX_SIZE,
});
export const windowHolds = (window: TileWindow, box: { minX: number; minY: number; width: number; height: number }) =>
  box.minX >= window.minX &&
  box.minY >= window.minY &&
  box.minX + box.width <= window.maxX &&
  box.minY + box.height <= window.maxY &&
  window.maxX - window.minX <= box.width * 4;
export const viewOrigin = (view: CameraView | null): HexPosition => view?.origin ?? worldOrigin();

export const moveCameraTo = (centerX: number, centerY: number): void => {
  const { col, row } = pixelToOffset(centerX, centerY);
  window.dispatchEvent(new CustomEvent("minimapCameraMove", { detail: Position.fromNormalized({ x: col, y: row }) }));
};

export const zoomCameraBy = (down: number): void => {
  if (down === 0) return;
  window.dispatchEvent(new CustomEvent("minimapZoom", { detail: { zoomOut: down > 0 } }));
};
