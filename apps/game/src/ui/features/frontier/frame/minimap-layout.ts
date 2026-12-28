import { HUD_SEATS } from "@/three/game-ui/hud-stage-view";
import { readCameraView } from "@/three/scenes/worldmap-camera-view";
import { hexKey, latticeHexBoundsForWorldRect, latticeToWorld } from "@/three/utils/hex-lattice";
import { FELT_CENTER } from "@/ui/config";
import { DEEP_DEPTH } from "@bibliothecadao/eternum";
import type { MapLayer } from "@bibliothecadao/types";
import type { MinimapMarker } from "@/ui/features/world/components/bottom-right-panel/minimap-markers";
import {
  groundToPixel,
  HEX_SIZE,
  type MinimapTile,
  offsetToPixel,
  viewOrigin,
} from "@/ui/features/world/components/bottom-right-panel/minimap-plan";

interface Point {
  x: number;
  y: number;
}
interface LayoutInput {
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
  at: Point;
  target: Point;
  tile?: MinimapTile;
  fade: number;
}

const RADIUS = HUD_SEATS.hex.radius;
const LAND = RADIUS - 23;
const MIN_TILE = 5;
const MAX_REACH = (LAND * HEX_SIZE) / MIN_TILE;
const ROOT = Math.sqrt(3);
const reach = ({ x, y }: Point) => Math.max((Math.abs(y) * 2) / ROOT, Math.abs(x) + Math.abs(y) / ROOT);
const local = ({ x, y }: Point, center: Point, zoom: number) => ({
  x: (x - center.x) * zoom,
  y: (y - center.y) * zoom,
});

function framing(points: readonly Point[], layer: MapLayer) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const center = points.length ? { x: (left + right) / 2, y: (top + bottom) / 2 } : { x: 0, y: 0 };
  let extent = 1;
  for (const point of points) extent = Math.max(extent, reach(local(point, center, 1)));
  const camera = readCameraView();
  const followsCamera = layer !== DEEP_DEPTH && extent > MAX_REACH;
  if (followsCamera && camera)
    return { center: groundToPixel(camera.target), zoom: MIN_TILE / HEX_SIZE, followsCamera };
  const ring = HEX_SIZE * (1 + ROOT) + 1;
  const zoom = Math.min(LAND / extent, RADIUS / (extent + ring));
  return { center, zoom, followsCamera };
}

function signSeats(radius: number) {
  const pitch = 2 * radius + 2;
  const count = Math.ceil((RADIUS * 2) / pitch);
  const seats: Point[] = [];
  for (let j = -count; j <= count; j++)
    for (let i = -count; i <= count; i++) {
      const point = { x: (i + j / 2) * pitch, y: (j * pitch * ROOT) / 2 };
      if (reach(point) <= RADIUS - radius - 2) seats.push(point);
    }
  return seats;
}

function pack(signs: Sign[], radius: number) {
  const seats = signSeats(radius);
  const rank = ({ marker }: Sign) => Number(marker.name !== "map-army");
  signs.sort((a, b) => rank(a) - rank(b) || reach(a.at) - reach(b.at) || a.at.y - b.at.y || a.at.x - b.at.x);
  const placed: Sign[] = [];
  for (const sign of signs) {
    if (!seats.length) break;
    if (reach(sign.at) > RADIUS) continue;
    let best = 0;
    let least = Infinity;
    for (const [index, { x, y }] of seats.entries()) {
      const distance = (x - sign.at.x) ** 2 + (y - sign.at.y) ** 2;
      if (distance < least) {
        best = index;
        least = distance;
      }
    }
    placed.push({ ...sign, at: seats.splice(best, 1)[0]! });
  }
  return placed;
}

function terrainCells(tiles: readonly MinimapTile[], center: Point, zoom: number, origin: Point) {
  const known = new Map(tiles.map((tile) => [hexKey(tile), tile]));
  const cells: Cell[] = [];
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
      if (edge > RADIUS - HEX_SIZE * zoom) continue;
      const tile = known.get(hexKey({ col: col + origin.x, row: row + origin.y }));
      const fade = Math.min(1, (RADIUS - edge) / (tile ? 23 : 34));
      cells.push({ tile, target, at, fade });
    }
  return cells;
}

export function minimapLayout({ tiles, markerOf, layer, scale }: LayoutInput) {
  const origin = viewOrigin(readCameraView());
  const offset = FELT_CENTER();
  const points: Point[] = [];
  const marks: Omit<Sign, "at">[] = [];
  for (const tile of tiles) {
    const marker = markerOf(tile);
    if (layer === DEEP_DEPTH && (!marker || marker.name === "portal")) continue;
    const target = offsetToPixel(tile.col - offset, tile.row - offset, origin);
    points.push(target);
    if (marker) marks.push({ tile, target, marker });
  }
  if (!points.length) {
    for (const tile of tiles) points.push(offsetToPixel(tile.col - offset, tile.row - offset, origin));
  }
  const { center, zoom, followsCamera } = framing(points, layer);
  const radius = (layer === DEEP_DEPTH ? 10 : 12) / scale;
  const signs = pack(
    marks.map((mark) => ({ ...mark, at: local(mark.target, center, zoom) })),
    radius,
  );
  const terrain = terrainCells(tiles, center, zoom, { x: origin.col + offset, y: origin.row + offset });
  return { signs, radius, terrain, layer, zoom, followsCamera, center };
}

export type MinimapLayout = ReturnType<typeof minimapLayout>;

export function widenMap(from: MinimapLayout, to: MinimapLayout) {
  if (from.zoom <= to.zoom || !from.terrain.length || !to.terrain.length || from.followsCamera) return;
  const before = new Map(from.signs.map(({ tile, at }) => [hexKey(tile), at]));
  const known = new Set(from.terrain.flatMap(({ tile }) => (tile ? [hexKey(tile)] : [])));
  if (!to.terrain.some(({ tile }) => tile && known.has(hexKey(tile)))) return;
  return (share: number): MinimapLayout => {
    const blend = (a: number, b: number) => a + (b - a) * share;
    const move = (a: Point, b: Point) => ({ x: blend(a.x, b.x), y: blend(a.y, b.y) });
    const zoom = blend(from.zoom, to.zoom);
    const center = move(from.center, to.center);
    const terrain = to.terrain.flatMap((cell) => {
      const at = local(cell.target, center, zoom);
      const room = RADIUS - reach(at);
      if (room < HEX_SIZE * zoom) return [];
      return [{ ...cell, at, fade: Math.min(cell.fade, room / 23) }];
    });
    const signs = to.signs.map((sign) => ({ ...sign, at: move(before.get(hexKey(sign.tile)) ?? sign.at, sign.at) }));
    return { ...to, terrain, signs, center, zoom };
  };
}
