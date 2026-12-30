import { darkGroundAt } from "@/three/terrain/ethereal-depths";
import type { DeepBoard } from "@/three/terrain/deep-lands";
import { MAP_RING_EDGES } from "@/three/terrain/ring-edges";
import { WORLDMAP_CAMERA_ZOOM } from "@/three/scenes/worldmap-camera-view-profile";
import { type CameraView, readCameraView } from "@/three/scenes/worldmap-camera-view";
import { hexKey, latticeHexBoundsForWorldRect, latticeToWorld } from "@/three/utils/hex-lattice";
import { FELT_CENTER } from "@/ui/config";
import { DEEP_DEPTH, expeditionCenter, type ExpeditionRules } from "@bibliothecadao/eternum";
import type { MapLayer } from "@bibliothecadao/types";
import type { MinimapMarker } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import {
  groundToPixel,
  HEX_SIZE,
  type MinimapTile,
  offsetToPixel,
  viewOrigin,
  scaleAt,
} from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

interface Point {
  x: number;
  y: number;
}
interface LayoutInput {
  rules: Pick<ExpeditionRules, "spacing">;
  deep: DeepBoard | null;
  camera?: CameraView | null;
  tiles: readonly MinimapTile[];
  markerOf: (tile: MinimapTile) => MinimapMarker | null;
  layer: MapLayer;
  scale: number;
}
interface Sign {
  tile: MinimapTile;
  marker: MinimapMarker;
  target: Point;
  at: Point;
}
interface Cell {
  dark: ReturnType<typeof darkGroundAt>;
  at: Point;
  tile?: MinimapTile;
}

export const RADIUS = 124;
const INSIDE = RADIUS - 3;
const ROOT = Math.sqrt(3);
const reach = ({ x, y }: Point) => Math.max((Math.abs(x) * 2) / ROOT, Math.abs(y) + Math.abs(x) / ROOT);
const local = ({ x, y }: Point, center: Point, zoom: number) => ({
  x: (x - center.x) * zoom,
  y: (y - center.y) * zoom,
});

function terrainCells(
  tiles: readonly MinimapTile[],
  center: Point,
  zoom: number,
  origin: Point,
  rules: LayoutInput["rules"] | null,
  markerOf: LayoutInput["markerOf"],
) {
  const known = new Map(tiles.map((tile) => [hexKey(tile), tile]));
  const terrain: Cell[] = [];
  const signs: Sign[] = [];
  const span = RADIUS / zoom;
  const { minCol, maxCol, minRow, maxRow } = latticeHexBoundsForWorldRect({
    minX: (center.x - span) / HEX_SIZE,
    maxX: (center.x + span) / HEX_SIZE,
    minZ: (center.y - span) / HEX_SIZE,
    maxZ: (center.y + span) / HEX_SIZE,
  });
  for (let row = minRow; row <= maxRow; row++)
    for (let col = minCol; col <= maxCol; col++) {
      const target = groundToPixel(latticeToWorld(col, row));
      const at = local(target, center, zoom);
      const edge = reach(at);
      if (edge > INSIDE - HEX_SIZE * zoom) continue;
      const hex = { col: col + origin.x, row: row + origin.y };
      const tile = known.get(hexKey(hex));
      terrain.push({ tile, at, dark: darkGroundAt(rules, hex, tile?.biome) });
      if (!tile) continue;
      const marker = markerOf(tile);
      if (marker && (rules || marker.name !== "portal")) signs.push({ tile, target, marker, at });
    }
  return { terrain, signs };
}

function ringBorders(
  rules: Pick<ExpeditionRules, "spacing">,
  origin: { col: number; row: number },
  center: Point,
  zoom: number,
) {
  const offset = FELT_CENTER();
  const board = expeditionCenter(rules, { col: origin.col + offset, row: origin.row + offset });
  const base = local(offsetToPixel(board.col - offset, board.row - offset, origin), center, zoom);
  const size = HEX_SIZE * zoom;
  const point = ({ x, y }: Point) => ({ x: base.x + x * size, y: base.y + y * size });
  return MAP_RING_EDGES.flatMap((edge) => {
    const from = point(edge.from.on);
    const to = point(edge.to.on);
    return Math.max(reach(from), reach(to)) <= INSIDE ? [{ at: point(edge.center), from, to }] : [];
  });
}

export function minimapLayout({ rules, deep, camera = readCameraView(), tiles, markerOf, layer, scale }: LayoutInput) {
  const origin = viewOrigin(camera);
  const offset = FELT_CENTER();
  const center = groundToPixel(camera?.target ?? { x: 0, z: 0 });
  const zoom = scaleAt(camera?.distance ?? WORLDMAP_CAMERA_ZOOM.defaultDistance, "badges");
  const radius = Math.min(HEX_SIZE * zoom, (layer === DEEP_DEPTH ? 10 : 12) / scale);
  const ringRules = layer === DEEP_DEPTH ? null : rules;
  const { terrain, signs } = terrainCells(
    tiles,
    center,
    zoom,
    { x: origin.col + offset, y: origin.row + offset },
    ringRules,
    markerOf,
  );
  const rings = ringRules ? ringBorders(ringRules, origin, center, zoom) : [];
  return { signs, radius, terrain, rings, layer, rules, deep, zoom, center };
}

export type MinimapLayout = ReturnType<typeof minimapLayout>;
