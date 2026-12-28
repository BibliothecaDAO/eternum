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

const HALF_LENGTH = HEX_SIZE * 0.42;
const HALF_WIDTH = HEX_SIZE * 0.07;
const EDGE_LIFT = 0.07;
const EDGE_RENDER_ORDER = 7;
const CORNERS_PER_EDGE = 4;
const COLOURS = { liked: new Color(LAND_EDGE_HEX.strong), disliked: new Color(LAND_EDGE_HEX.weak) };

const edgeCorners = ({ plot, beside }: PlotEdge): GroundPoint[] => {
  const middle = { x: (plot.x + beside.x) / 2, z: (plot.z + beside.z) / 2 };
  const reach = Math.hypot(beside.x - plot.x, beside.z - plot.z);
  const across = { x: (beside.x - plot.x) / reach, z: (beside.z - plot.z) / reach };
  return [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => ({
      x: middle.x + across.x * side * HALF_WIDTH - across.z * end * HALF_LENGTH,
      z: middle.z + across.z * side * HALF_WIDTH + across.x * end * HALF_LENGTH,
    })),
  );
};

const buildPlotEdges = (edges: readonly PlotEdge[], terrain: TerrainSurface): BufferGeometry => {
  const positions: number[] = [];
  const colours: number[] = [];
  const indices: number[] = [];
  for (const edge of edges) {
    const first = positions.length / 3;
    const ground = [edge.plot, edge.beside].map(({ x, z }) => terrain.sampleHeight(x, z));
    const colour = edge.liked ? COLOURS.liked : COLOURS.disliked;
    for (const { x, z } of edgeCorners(edge)) {
      positions.push(x, Math.max(...ground) + EDGE_LIFT, z);
      colours.push(colour.r, colour.g, colour.b);
    }
    indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
  }
  return new BufferGeometry()
    .setAttribute("position", new BufferAttribute(new Float32Array(positions), 3))
    .setAttribute("color", new BufferAttribute(new Float32Array(colours), 3))
    .setIndex(indices);
};

export class PlotEdgeLayer {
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
    });
    this.mesh = new Mesh(buildPlotEdges([], terrain), material);
    this.mesh.name = "plot-edges";
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = EDGE_RENDER_ORDER;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  draw(edges: readonly PlotEdge[]): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = buildPlotEdges(edges, this.terrain);
    this.mesh.visible = edges.length > 0;
  }

  edgeCount(): number {
    return this.mesh.geometry.getAttribute("position").count / CORNERS_PER_EDGE;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
