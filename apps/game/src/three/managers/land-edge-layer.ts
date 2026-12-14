import { HEX_SIZE } from "@/three/constants";
import type { TerrainSurface } from "@/three/terrain/terrain-surface";
import { HUD_SHEET } from "@/tokens";
import type { LandEdge } from "@bibliothecadao/eternum";
import { DoubleSide, Mesh, MeshBasicMaterial, type Scene } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { HexSpace } from "../utils/utils";
import { createArrowGeometry, createBandGeometry, layOnGround } from "./hex-ring";

export interface LandEdgeHex {
  hex: { col: number; row: number };
  edge: LandEdge;
}

const EDGE_LIFT = 0.06;
const EDGE_RENDER_ORDER = 7;

const LOOKS = {
  strong: { color: HUD_SHEET.good, points: "up" },
  weak: { color: HUD_SHEET.bad, points: "down" },
} as const satisfies Record<LandEdge, { color: string; points: "up" | "down" }>;

const EDGES = Object.keys(LOOKS) as LandEdge[];

const createEdgeShape = (points: "up" | "down") => {
  const parts = [
    createBandGeometry(HEX_SIZE * 0.96, HEX_SIZE * 0.88),
    createArrowGeometry(points, HEX_SIZE * 0.13, -HEX_SIZE * 0.66),
  ];
  const shape = mergeGeometries(parts);
  parts.forEach((part) => part.dispose());
  return shape;
};

const sameEdges = (left: readonly LandEdgeHex[], right: readonly LandEdgeHex[]): boolean =>
  left.length === right.length &&
  left.every((drawn, index) => {
    const next = right[index]!;
    return drawn.edge === next.edge && drawn.hex.col === next.hex.col && drawn.hex.row === next.hex.row;
  });

export class LandEdgeLayer {
  private readonly shapes = { strong: createEdgeShape("up"), weak: createEdgeShape("down") };
  private readonly meshes: Record<LandEdge, Mesh>;
  private drawn: readonly LandEdgeHex[] = [];

  constructor(
    scene: Scene,
    private readonly terrain: TerrainSurface,
    private readonly space: HexSpace,
  ) {
    this.meshes = { strong: this.createMesh("strong"), weak: this.createMesh("weak") };
    scene.add(this.meshes.strong, this.meshes.weak);
  }

  draw(edges: readonly LandEdgeHex[]): void {
    if (sameEdges(this.drawn, edges)) return;
    this.drawn = edges;
    this.redraw();
  }

  redraw(): void {
    for (const edge of EDGES) this.layEdge(edge);
  }

  counts(): Record<LandEdge, number> {
    const count = (edge: LandEdge) => this.drawn.filter((hex) => hex.edge === edge).length;
    return { strong: count("strong"), weak: count("weak") };
  }

  dispose(): void {
    for (const edge of EDGES) {
      const mesh = this.meshes[edge];
      mesh.removeFromParent();
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
      this.shapes[edge].dispose();
    }
  }

  private layEdge(edge: LandEdge): void {
    const mesh = this.meshes[edge];
    const copies = this.drawn
      .filter((hex) => hex.edge === edge)
      .map(({ hex }) => {
        const { x, z } = this.space.positionForHex(hex);
        return { x, z };
      });
    mesh.geometry.dispose();
    mesh.geometry = layOnGround(this.shapes[edge], copies, this.terrain, EDGE_LIFT);
    mesh.visible = copies.length > 0;
  }

  private createMesh(edge: LandEdge): Mesh {
    const material = new MeshBasicMaterial({
      color: LOOKS[edge].color,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
      side: DoubleSide,
    });
    const mesh = new Mesh(layOnGround(this.shapes[edge], [], this.terrain, EDGE_LIFT), material);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = EDGE_RENDER_ORDER;
    mesh.raycast = () => {};
    return mesh;
  }
}
