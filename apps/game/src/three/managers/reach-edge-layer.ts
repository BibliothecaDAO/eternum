import { hideUntilPlay, setLayerVisible } from "../first-draw-steps";
import { HEX_SIZE } from "@/three/constants";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import { ActionType } from "@bibliothecadao/eternum";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, type Scene } from "three";
import { resolveHighlightLayerPalette } from "./worldmap-interaction-palette";

export type PlotMark = "free_plot" | "helped_plot" | "picked_plot" | "lesson_plot";
export type ReachMark = ActionType | PlotMark;

export interface ReachTile {
  x: number;
  z: number;
  mark: ReachMark;
}

const EDGE_REACH = HEX_SIZE * 0.98;
const EDGE_WIDTH = HEX_SIZE * 0.08;
const DARK_LINE_WIDTH = EDGE_WIDTH / 3;
const DARK_LINE_COLOUR = new Color(0x2b1d14);
const EDGE_LIFT = 0.05;
const EDGE_RENDER_ORDER = 6;
const VERTICES_PER_LINE = 4;
const VERTICES_PER_SIDE = 2 * VERTICES_PER_LINE;
type Corner = { x: number; z: number };

const CORNERS = Array.from({ length: 6 }, (_, corner) => {
  const angle = (Math.PI / 3) * corner - Math.PI / 2;
  return { x: Math.cos(angle) * EDGE_REACH, z: Math.sin(angle) * EDGE_REACH };
});
const NEIGHBOURS = Array.from({ length: 6 }, (_, side) => {
  const angle = (Math.PI / 3) * (side + 0.5) - Math.PI / 2;
  return { x: Math.cos(angle) * HEX_SIZE * Math.sqrt(3), z: Math.sin(angle) * HEX_SIZE * Math.sqrt(3) };
});
const inwardBy = (width: number): number => width / Math.sin(Math.PI / 3);
const LIGHT_LINE = { from: 0, to: inwardBy(EDGE_WIDTH) };
const DARK_LINE = { from: LIGHT_LINE.to, to: inwardBy(EDGE_WIDTH + DARK_LINE_WIDTH) };

const PLOT_RANK: Record<PlotMark, number> = { free_plot: 0, helped_plot: 1, picked_plot: 2, lesson_plot: 3 };

const placeKey = (x: number, z: number): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

const along = (from: Corner, to: Corner, inward: number): Corner => ({
  x: from.x + ((to.x - from.x) * inward) / EDGE_REACH,
  z: from.z + ((to.z - from.z) * inward) / EDGE_REACH,
});

const cornerOf = (side: number) => CORNERS[(side + 6) % 6];

const isPlot = (mark: ReachMark): mark is PlotMark => mark in PLOT_RANK;

const drawsSharedLine = (mark: PlotMark, beside: PlotMark, side: number): boolean =>
  mark === beside ? side < NEIGHBOURS.length / 2 : PLOT_RANK[mark] > PLOT_RANK[beside];

const edgedSidesOf = (tile: ReachTile, reach: ReadonlyMap<string, ReachMark>): boolean[] =>
  NEIGHBOURS.map(({ x, z }, side) => {
    const beside = reach.get(placeKey(tile.x + x, tile.z + z));
    if (beside === undefined) return true;
    if (isPlot(tile.mark) && isPlot(beside)) return drawsSharedLine(tile.mark, beside, side);
    return tile.mark !== ActionType.Move && beside !== tile.mark;
  });

const innerCorner = (sides: readonly boolean[], corner: number, otherSide: number, inward: number): Corner =>
  sides[(otherSide + 6) % 6]
    ? along(cornerOf(corner), { x: 0, z: 0 }, inward)
    : along(cornerOf(corner), cornerOf(otherSide === corner ? corner + 1 : corner - 1), inward);

const lineAlong = (sides: readonly boolean[], side: number, { from, to }: typeof LIGHT_LINE): Corner[] =>
  [from, to].flatMap((inward) => [
    innerCorner(sides, side, side - 1, inward),
    innerCorner(sides, side + 1, side + 1, inward),
  ]);

const buildReachEdges = (tiles: readonly ReachTile[], terrain: TerrainSurface): BufferGeometry => {
  const reach = new Map(tiles.map((tile) => [placeKey(tile.x, tile.z), tile.mark]));
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const tile of tiles) {
    const y = terrain.sampleHeight(tile.x, tile.z) + EDGE_LIFT;
    const colour = new Color(resolveHighlightLayerPalette(tile.mark).routeColor);
    const sides = edgedSidesOf(tile, reach);
    sides.forEach((edged, side) => {
      if (!edged) return;
      const lines = [
        { line: LIGHT_LINE, colour },
        { line: DARK_LINE, colour: DARK_LINE_COLOUR },
      ];
      for (const { line, colour } of lines) {
        const first = positions.length / 3;
        for (const { x, z } of lineAlong(sides, side, line)) {
          positions.push(tile.x + x, y, tile.z + z);
          colours.push(colour.r, colour.g, colour.b);
        }
        indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
      }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colours), 3));
  geometry.setIndex(indices);
  return geometry;
};

export class ReachEdgeLayer {
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(
    scene: Scene,
    private readonly terrain: TerrainSurface,
  ) {
    const material = new MeshBasicMaterial({
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
      vertexColors: true,
      side: DoubleSide,
      forceSinglePass: true,
    });
    this.mesh = new Mesh(buildReachEdges([], terrain), material);
    this.mesh.name = "reach-edges";
    hideUntilPlay(this.mesh);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EDGE_RENDER_ORDER;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  draw(tiles: readonly ReachTile[]): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildReachEdges(tiles, this.terrain);
    setLayerVisible(this.mesh, this.sideCount() > 0);
  }

  sideCount(): number {
    return this.mesh.geometry.getAttribute("position").count / VERTICES_PER_SIDE;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
