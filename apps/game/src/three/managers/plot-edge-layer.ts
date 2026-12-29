import { hideUntilPlay, setLayerVisible } from "../first-draw-steps";
import { HEX_SIZE } from "@/three/constants";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import { LAND_EDGE_HEX } from "@/tokens";
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, type Scene } from "three";

interface GroundPoint {
  x: number;
  z: number;
}

export interface PlotEdge {
  plot: GroundPoint;
  beside: GroundPoint;
  liked: boolean;
}

const HALF_LENGTH = HEX_SIZE * 0.45;
const HALF_WIDTH = HEX_SIZE * 0.1;
const CROSS_ARM = HEX_SIZE * 0.3;
const CROSS_WIDTH = HEX_SIZE * 0.08;
const CROSS_LIFT = 0.02;
const EDGE_LIFT = 0.07;
const EDGE_RENDER_ORDER = 7;
const COLOURS = { liked: new Color(LAND_EDGE_HEX.strong), disliked: new Color(LAND_EDGE_HEX.weak) };

interface Bar {
  corners: GroundPoint[];
  lift: number;
}

const edgeBars = ({ plot, beside, liked }: PlotEdge): Bar[] => {
  const middle = { x: (plot.x + beside.x) / 2, z: (plot.z + beside.z) / 2 };
  const reach = Math.hypot(beside.x - plot.x, beside.z - plot.z);
  const across = { x: (beside.x - plot.x) / reach, z: (beside.z - plot.z) / reach };
  const along = { x: -across.z, z: across.x };
  const edge = { corners: barCorners(middle, along, HALF_LENGTH, HALF_WIDTH), lift: EDGE_LIFT };
  if (liked) return [edge];
  const arms = [-1, 1].map((turn) => ({
    x: (along.x + turn * across.x) * Math.SQRT1_2,
    z: (along.z + turn * across.z) * Math.SQRT1_2,
  }));
  return [
    edge,
    ...arms.map((arm) => ({
      corners: barCorners(middle, arm, CROSS_ARM, CROSS_WIDTH),
      lift: EDGE_LIFT + CROSS_LIFT,
    })),
  ];
};

const barCorners = (middle: GroundPoint, along: GroundPoint, halfLength: number, halfWidth: number): GroundPoint[] =>
  [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => ({
      x: middle.x + along.z * side * halfWidth + along.x * end * halfLength,
      z: middle.z - along.x * side * halfWidth + along.z * end * halfLength,
    })),
  );

const buildPlotEdges = (edges: readonly PlotEdge[], terrain: TerrainSurface): BufferGeometry => {
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const edge of edges) {
    const ground = Math.max(...[edge.plot, edge.beside].map(({ x, z }) => terrain.sampleHeight(x, z)));
    const colour = edge.liked ? COLOURS.liked : COLOURS.disliked;
    for (const { corners, lift } of edgeBars(edge)) {
      const first = positions.length / 3;
      for (const { x, z } of corners) {
        positions.push(x, ground + lift, z);
        colours.push(colour.r, colour.g, colour.b);
      }
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  return new BufferGeometry()
    .setAttribute("position", new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute("color", new BufferAttribute(new Float32Array(colours), 3))
    .setIndex(indices);
};

export class PlotEdgeLayer {
  private edges = 0;
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;

  constructor(
    scene: Scene,
    private readonly terrain: TerrainSurface,
  ) {
    const material = new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexColors: true,
      side: DoubleSide,
      forceSinglePass: true,
    });
    this.mesh = new Mesh(buildPlotEdges([], terrain), material);
    this.mesh.name = "plot-edges";
    hideUntilPlay(this.mesh);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EDGE_RENDER_ORDER;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  draw(edges: readonly PlotEdge[]): void {
    this.edges = edges.length;
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildPlotEdges(edges, this.terrain);
    setLayerVisible(this.mesh, edges.length > 0);
  }

  edgeCount(): number {
    return this.edges;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
