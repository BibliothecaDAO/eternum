import { HEX_SIZE } from "@/three/constants";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import { ActionType } from "@bibliothecadao/eternum";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, type Scene } from "three";
import { resolveHighlightLayerPalette } from "./worldmap-interaction-palette";

export interface ReachTile {
  x: number;
  z: number;
  actionType: ActionType;
}

const EDGE_REACH = HEX_SIZE * 0.98;
const EDGE_WIDTH = HEX_SIZE * 0.08;
const EDGE_LIFT = 0.05;
const EDGE_RENDER_ORDER = 6;
const VERTICES_PER_SIDE = 4;
const CORNERS = Array.from({ length: 6 }, (_, corner) => {
  const angle = (Math.PI / 3) * corner - Math.PI / 2;
  return { x: Math.cos(angle) * EDGE_REACH, z: Math.sin(angle) * EDGE_REACH };
});
const NEIGHBOURS = Array.from({ length: 6 }, (_, side) => {
  const angle = (Math.PI / 3) * (side + 0.5) - Math.PI / 2;
  return { x: Math.cos(angle) * HEX_SIZE * Math.sqrt(3), z: Math.sin(angle) * HEX_SIZE * Math.sqrt(3) };
});
const INWARD = EDGE_WIDTH / Math.sin(Math.PI / 3);

const placeKey = (x: number, z: number): string => `${Math.round(x * 10)},${Math.round(z * 10)}`;

const along = (from: { x: number; z: number }, to: { x: number; z: number }) => ({
  x: from.x + ((to.x - from.x) * INWARD) / EDGE_REACH,
  z: from.z + ((to.z - from.z) * INWARD) / EDGE_REACH,
});

const cornerOf = (side: number) => CORNERS[(side + 6) % 6];

const edgedSidesOf = (tile: ReachTile, reach: ReadonlyMap<string, ActionType>): boolean[] =>
  NEIGHBOURS.map(({ x, z }) => {
    const beside = reach.get(placeKey(tile.x + x, tile.z + z));
    if (beside === undefined) return true;
    return tile.actionType !== ActionType.Move && beside !== tile.actionType;
  });

const innerCorner = (sides: readonly boolean[], corner: number, otherSide: number) =>
  sides[(otherSide + 6) % 6]
    ? along(cornerOf(corner), { x: 0, z: 0 })
    : along(cornerOf(corner), cornerOf(otherSide === corner ? corner + 1 : corner - 1));

const buildReachEdges = (tiles: readonly ReachTile[], terrain: TerrainSurface): BufferGeometry => {
  const reach = new Map(tiles.map((tile) => [placeKey(tile.x, tile.z), tile.actionType]));
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const tile of tiles) {
    const y = terrain.sampleHeight(tile.x, tile.z) + EDGE_LIFT;
    const colour = new Color(resolveHighlightLayerPalette(tile.actionType).routeColor);
    const sides = edgedSidesOf(tile, reach);
    sides.forEach((edged, side) => {
      if (!edged) return;
      const first = positions.length / 3;
      const quad = [
        cornerOf(side),
        cornerOf(side + 1),
        innerCorner(sides, side, side - 1),
        innerCorner(sides, side + 1, side + 1),
      ];
      for (const { x, z } of quad) {
        positions.push(tile.x + x, y, tile.z + z);
        colours.push(colour.r, colour.g, colour.b);
      }
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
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
    });
    this.mesh = new Mesh(buildReachEdges([], terrain), material);
    this.mesh.name = "reach-edges";
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EDGE_RENDER_ORDER;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  draw(tiles: readonly ReachTile[]): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildReachEdges(tiles, this.terrain);
    this.mesh.visible = this.sideCount() > 0;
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
