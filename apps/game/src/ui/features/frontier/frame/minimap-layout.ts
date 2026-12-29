import { darkGroundAt } from "@/three/terrain/ethereal-depths";
import type { DeepBoard } from "@/three/terrain/deep-lands";
import { MAP_RING_EDGES } from "@/three/terrain/ring-edges";
import { WORLDMAP_CAMERA_ZOOM } from "@/three/scenes/worldmap-camera-view-profile";
import { HUD_SEATS } from "@/three/game-ui/hud-stage-view";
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

const RADIUS = HUD_SEATS.hex.radius;
const ROOT = Math.sqrt(3);
const reach = ({ x, y }: Point) => Math.max((Math.abs(y) * 2) / ROOT, Math.abs(x) + Math.abs(y) / ROOT);
const local = ({ x, y }: Point, center: Point, zoom: number) => ({
  x: (x - center.x) * zoom,
  y: (y - center.y) * zoom,
});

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

function terrainCells(
  tiles: readonly MinimapTile[],
  center: Point,
  zoom: number,
  origin: Point,
  rules: LayoutInput["rules"] | null,
) {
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
      const hex = { col: col + origin.x, row: row + origin.y };
      const tile = known.get(hexKey(hex));
      cells.push({ tile, at, dark: darkGroundAt(rules, hex, tile?.biome) });
    }
  return cells;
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
    return Math.max(reach(from), reach(to)) <= RADIUS ? [{ at: point(edge.center), from, to }] : [];
  });
}

export function minimapLayout({ rules, deep, camera = readCameraView(), tiles, markerOf, layer, scale }: LayoutInput) {
  const origin = viewOrigin(camera);
  const offset = FELT_CENTER();
  const center = groundToPixel(camera?.target ?? { x: 0, z: 0 });
  const zoom = scaleAt(camera?.distance ?? WORLDMAP_CAMERA_ZOOM.defaultDistance, "badges");
  const radius = (layer === DEEP_DEPTH ? 10 : 12) / scale;
  const marks: Sign[] = [];
  for (const tile of tiles) {
    const target = offsetToPixel(tile.col - offset, tile.row - offset, origin);
    const at = local(target, center, zoom);
    if (reach(at) > RADIUS) continue;
    const marker = markerOf(tile);
    if (!marker || (layer === DEEP_DEPTH && marker.name === "portal")) continue;
    marks.push({ tile, target, marker, at });
  }
  const signs = pack(marks, radius);
  const ringRules = layer === DEEP_DEPTH ? null : rules;
  const terrain = terrainCells(tiles, center, zoom, { x: origin.col + offset, y: origin.row + offset }, ringRules);
  const rings = ringRules ? ringBorders(ringRules, origin, center, zoom) : [];
  return { signs, radius, terrain, rings, layer, rules, deep, zoom, center };
}

export type MinimapLayout = ReturnType<typeof minimapLayout>;
