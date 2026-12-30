import { FLAT_EFFECT } from "../materials/effect-sides";
import { hideUntilPlay, setLayerVisible } from "../first-draw-steps";
import { type TerrainSurface } from "@/three/terrain/terrain-surface";
import { hexGeometryDebugger } from "@/three/utils/hex-geometry-debug";
import { HexGeometryPool } from "@/three/utils/hex-geometry-pool";
import { CameraView } from "../scenes/camera-view";
import { type ActionHighlightDescriptor, ActionType } from "@bibliothecadao/eternum";
import type { GhostEffect } from "@/three/managers/building-ghost";
import type { HexPosition } from "@bibliothecadao/types";
import gsap from "gsap";
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshBasicMaterial, Scene, Vector3 } from "three";
import { hexKey } from "../utils/hex-lattice";
import { WORLD_HEX_SPACE, type HexSpace } from "../utils/utils";
import { layOnGround, layCopyOnGround } from "./hex-ring";
import { HIGHLIGHT_LAYER_PALETTES, resolveHighlightLayerPalette } from "./worldmap-interaction-palette";
import { LandEdgeLayer, type LandEdgeHex } from "./land-edge-layer";
import { PlotEdgeLayer } from "./plot-edge-layer";
import { ReachEdgeLayer, type PlotMark, type ReachMark } from "./reach-edge-layer";

const ORDER_LIGHT = {
  [CameraView.Close]: {
    reach: 0.88,
    endpoint: 0.52,
    frontier: 0.7,
    routeOpacity: 0.18,
    endpointOpacity: 0.21,
    frontierOpacity: 0.28,
  },
  [CameraView.Medium]: {
    reach: 0.92,
    endpoint: 0.56,
    frontier: 0.74,
    routeOpacity: 0.2,
    endpointOpacity: 0.24,
    frontierOpacity: 0.32,
  },
  [CameraView.Far]: {
    reach: 0.98,
    endpoint: 0.62,
    frontier: 0.84,
    routeOpacity: 0.26,
    endpointOpacity: 0.3,
    frontierOpacity: 0.4,
  },
} satisfies Record<CameraView, object>;
const WHITE = new Color(0xffffff);
const LESSON_LIGHT = { opacity: 0.6, scale: 0.88 };
const ROLLED_IN_TILES = 120;
const ROLL_IN_SECONDS = 0.35;
const FACE_STEPS = 4;

interface PlateCopy {
  x: number;
  z: number;
  scale: number;
  color: Color;
}

interface HighlightRenderLayer {
  mesh: Mesh;
  material: MeshBasicMaterial;
  /** How far above its hex's ground the layer lies. */
  lift: number;
  copies: PlateCopy[];
}

type IsEntering = (descriptor: ActionHighlightDescriptor) => boolean;

const sameOptionalHex = (
  left: { col: number; row: number } | null,
  right: { col: number; row: number } | null,
): boolean => left === right || (left !== null && right !== null && left.col === right.col && left.row === right.row);

/** Whether a drawn hex would be drawn the same way: same layers, colour and scale. */
const looksTheSame = (drawn: ActionHighlightDescriptor | undefined, next: ActionHighlightDescriptor): boolean =>
  drawn !== undefined && drawn.actionType === next.actionType && drawn.via === next.via;

const fillsTile = ({ actionType }: ActionHighlightDescriptor): boolean => actionType !== ActionType.Help;

const isAlreadyDrawn = (
  descriptors: ActionHighlightDescriptor[],
  drawn: ReadonlyMap<string, ActionHighlightDescriptor>,
): boolean =>
  descriptors.length === drawn.size &&
  descriptors.every((descriptor) => looksTheSame(drawn.get(hexKey(descriptor.hex)), descriptor));

const createMesh = (geometry: BufferGeometry, material: MeshBasicMaterial, renderOrder: number): Mesh => {
  const mesh = new Mesh(geometry, material);
  hideUntilPlay(mesh);
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.raycast = () => {};
  return mesh;
};

const paintCopies = (geometry: BufferGeometry, copies: readonly PlateCopy[], verticesPerCopy: number): void => {
  const colors = new Float32Array(copies.length * verticesPerCopy * 3);
  copies.forEach(({ color }, copy) => {
    for (let vertex = 0; vertex < verticesPerCopy; vertex++)
      color.toArray(colors, (copy * verticesPerCopy + vertex) * 3);
  });
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
};

export class HighlightHexManager {
  private readonly plate: BufferGeometry;
  private light = ORDER_LIGHT[CameraView.Medium];
  private readonly reachLayer: HighlightRenderLayer;
  private readonly endpointLayer: HighlightRenderLayer;
  private readonly frontierLayer: HighlightRenderLayer;
  private teachLayer: HighlightRenderLayer;
  private readonly reachEdges: ReachEdgeLayer;
  private readonly landEdges: LandEdgeLayer;
  private readonly plotEdges: PlotEdgeLayer;
  private hexGeometryPool: HexGeometryPool;
  private highlightTimeline: gsap.core.Timeline | null = null;
  private drawnDescriptors: ActionHighlightDescriptor[] = [];
  private helpedPlots: readonly HexPosition[] = [];
  private teachHex: HexPosition | null = null;
  private markedPlots: { hexes: readonly HexPosition[]; mark: PlotMark } = { hexes: [], mark: "free_plot" };
  private readonly rolloutConfig = {
    stepDelay: 0.018,
    entryDuration: 0.18,
    initialScale: 0.01,
    ease: "power2.out",
  };

  constructor(
    private scene: Scene,
    /** The ground every lit hex lies on. */
    private readonly terrain: TerrainSurface,
    /** The owning scene's hex space: the world map's floating origin, or the local realm scene's own lattice. */
    private readonly space: HexSpace = WORLD_HEX_SPACE,
  ) {
    this.hexGeometryPool = HexGeometryPool.getInstance();

    this.plate = this.hexGeometryPool.getGeometry("highlight");
    hexGeometryDebugger.trackSharedGeometryUsage();

    this.reachLayer = this.createLayer({ opacity: this.light.routeOpacity, renderOrder: 5, lift: 0.03 });
    this.endpointLayer = this.createLayer({ opacity: this.light.endpointOpacity, renderOrder: 6, lift: 0.04 });
    this.frontierLayer = this.createLayer({ opacity: this.light.frontierOpacity, renderOrder: 7, lift: 0.05 });
    this.teachLayer = this.createLayer({
      opacity: LESSON_LIGHT.opacity,
      renderOrder: 8,
      lift: 0.035,
    });

    this.reachEdges = new ReachEdgeLayer(scene, terrain);
    this.landEdges = new LandEdgeLayer(scene, terrain, space);
    this.plotEdges = new PlotEdgeLayer(scene, terrain);
  }

  private createLayer(config: { opacity: number; renderOrder: number; lift: number }): HighlightRenderLayer {
    const material = new MeshBasicMaterial({
      ...FLAT_EFFECT,
      opacity: config.opacity,
      toneMapped: false,
      vertexColors: true,
    });
    hexGeometryDebugger.trackMaterialClone();

    const mesh = createMesh(this.buildLayerGeometry([], config.lift), material, config.renderOrder);
    this.scene.add(mesh);

    return {
      mesh,
      material,
      lift: config.lift,
      copies: [],
    };
  }

  /**
   * Draws the given hexes. Hexes already drawn stay where they are and only new ones roll in, so republishing an
   * unchanged set (a new block, a zoom band) changes nothing on screen.
   */
  highlightHexes(descriptors: ActionHighlightDescriptor[], landEdges: readonly LandEdgeHex[] = []) {
    this.landEdges.draw(landEdges);
    const next = descriptors;
    const drawn = new Map(this.drawnDescriptors.map((descriptor) => [hexKey(descriptor.hex), descriptor]));
    if (isAlreadyDrawn(next, drawn)) {
      return;
    }

    this.drawLayers(next, (descriptor) => !drawn.has(hexKey(descriptor.hex)));
  }

  setTeachHex(hex: { col: number; row: number } | null): void {
    const next = hex ? { col: hex.col, row: hex.row } : null;
    if (sameOptionalHex(this.teachHex, next)) return;
    this.teachHex = next;
    this.renderTeachHex();
  }

  markPlots(hexes: readonly HexPosition[], mark: PlotMark): void {
    this.markedPlots = { hexes, mark };
    this.drawEdges();
  }

  showNeighbours(plot: HexPosition | undefined, effect: GhostEffect | undefined): void {
    this.helpedPlots = effect?.helped ?? [];
    this.drawEdges();
    const at = plot && this.space.positionForHex(plot);
    const edges = at ? (effect?.edges ?? []) : [];
    this.plotEdges.draw(
      edges.map(({ beside, liked }) => ({ plot: at!, beside: this.space.positionForHex(beside), liked })),
    );
  }

  private renderTeachHex(): void {
    this.drawEdges();
    const lit = this.litTeachHex();
    if (!lit) {
      this.resetLayer(this.teachLayer);
      return;
    }
    const { x, z } = this.space.positionForHex(lit);
    const color = new Color(HIGHLIGHT_LAYER_PALETTES.lesson_plot.routeColor);
    this.drapeLayer(this.teachLayer, [{ x, z, scale: LESSON_LIGHT.scale, color }]);
  }

  private litTeachHex(): HexPosition | null {
    const hasOrder = this.drawnDescriptors.some(({ hex }) => sameOptionalHex(hex, this.teachHex));
    return hasOrder ? null : this.teachHex;
  }

  private drawEdges(): void {
    const lit = this.litTeachHex();
    const marked = (hexes: readonly HexPosition[], mark: ReachMark) =>
      hexes.map((hex) => ({ ...this.space.positionForHex(hex), mark }));
    this.reachEdges.draw([
      ...this.drawnDescriptors.flatMap(({ hex, actionType }) =>
        actionType === ActionType.Move || actionType === ActionType.Explore ? [] : marked([hex], actionType),
      ),
      ...marked(this.helpedPlots, "helped_plot"),
      ...marked(this.markedPlots.hexes, this.markedPlots.mark),
      ...marked(lit ? [lit] : [], "lesson_plot"),
    ]);
  }

  setCameraView(view: CameraView): void {
    const light = ORDER_LIGHT[view];
    if (this.light === light) return;
    this.light = light;
    if (this.drawnDescriptors.length) this.drawLayers(this.drawnDescriptors, () => false);
  }

  updatePulse(): void {
    if (!this.reachLayer.copies.length) return;
    const pulse = Math.abs(Math.sin(performance.now() / 500)) / 16;
    this.reachLayer.material.opacity = this.light.routeOpacity + pulse * 1.25;
    this.endpointLayer.material.opacity = this.light.endpointOpacity + pulse * 1.5;
    this.frontierLayer.material.opacity = this.light.frontierOpacity + pulse * 1.8;
  }

  private drawLayers(descriptors: ActionHighlightDescriptor[], isEntering: IsEntering): void {
    this.drawnDescriptors = descriptors;
    this.highlightTimeline?.kill();
    this.highlightTimeline = null;
    this.renderTeachHex();

    const filled = descriptors.filter(fillsTile);
    const moves = filled.filter(({ actionType, via }) => actionType === ActionType.Move && !via);
    const explores = filled.filter(({ actionType, via }) => actionType === ActionType.Explore && !via);
    const timeline = gsap.timeline();
    this.populateLayer(this.reachLayer, filled, timeline, isEntering, {
      getColor: ({ actionType, via }) =>
        new Color(resolveHighlightLayerPalette(actionType).routeColor).multiplyScalar(
          via === "shared" ? 0.55 : via ? 0.62 : 0.78,
        ),
      getScale: ({ via }) => this.light.reach + (via === "shared" ? -0.04 : via ? 0 : 0.06),
    });
    this.populateLayer(this.endpointLayer, moves, timeline, isEntering, {
      getColor: () => new Color(HIGHLIGHT_LAYER_PALETTES.move.endpointColor).lerp(WHITE, 0.12),
      getScale: () => this.light.endpoint,
    });
    this.populateLayer(this.frontierLayer, explores, timeline, isEntering, {
      getColor: () => new Color(HIGHLIGHT_LAYER_PALETTES.explore.endpointColor),
      getScale: () => this.light.frontier,
    });
    this.updatePulse();
    this.highlightTimeline = timeline;
  }

  /** Writes a layer's instances: a hex already drawn sits at its full scale, a new one rolls in after the new ones before it. */
  private populateLayer(
    layer: HighlightRenderLayer,
    descriptors: ActionHighlightDescriptor[],
    timeline: gsap.core.Timeline,
    isEntering: IsEntering,
    style: {
      getColor: (descriptor: ActionHighlightDescriptor) => Color;
      getScale: (descriptor: ActionHighlightDescriptor) => number;
    },
  ): void {
    if (!descriptors.length) {
      this.resetLayer(layer);
      return;
    }
    let rolling = 0;
    const rollsIn = descriptors.map((descriptor) => {
      const rolls = isEntering(descriptor) && rolling < ROLLED_IN_TILES;
      if (rolls) rolling += 1;
      return rolls;
    });
    const stepDelay = Math.min(this.rolloutConfig.stepDelay, ROLL_IN_SECONDS / Math.max(1, rolling));
    const copies = descriptors.map((descriptor, index) => {
      const { x, z } = this.space.positionForHex(descriptor.hex);
      const scale = rollsIn[index] ? this.rolloutConfig.initialScale : style.getScale(descriptor);
      return { x, z, scale, color: style.getColor(descriptor) };
    });
    this.drapeLayer(layer, copies);

    let enteringIndex = 0;
    copies.forEach((copy, index) => {
      const descriptor = descriptors[index];
      if (!rollsIn[index]) return;
      const startTime = enteringIndex * stepDelay;
      enteringIndex += 1;
      timeline.to(
        copy,
        {
          scale: style.getScale(descriptor),
          duration: this.rolloutConfig.entryDuration,
          ease: this.rolloutConfig.ease,
          onUpdate: () => layCopyOnGround(layer.mesh.geometry, index, this.plate, copy, this.terrain, layer.lift),
        },
        startTime,
      );
    });
  }

  private buildLayerGeometry(copies: readonly PlateCopy[], lift: number): BufferGeometry {
    const geometry = layOnGround(this.plate, copies, this.terrain, lift);
    paintCopies(geometry, copies, this.plate.getAttribute("position").count);
    return geometry;
  }

  private drapeLayer(layer: HighlightRenderLayer, copies: PlateCopy[]): void {
    layer.copies = copies;
    setLayerVisible(layer.mesh, copies.length > 0);
    layer.mesh.geometry.dispose();
    layer.mesh.geometry = this.buildLayerGeometry(copies, layer.lift);
  }

  private resetLayer(layer: HighlightRenderLayer): void {
    this.drapeLayer(layer, []);
  }

  /** What is drawn, for the page's dev report: each layer's count and the centre of every plate on every layer. */
  getDebugState() {
    const layers = {
      reach: this.reachLayer,
      endpoint: this.endpointLayer,
      frontier: this.frontierLayer,
      teach: this.teachLayer,
    };
    return {
      reachCount: this.reachLayer.copies.length,
      reachEdgeSides: this.reachEdges.sideCount(),
      teachCount: this.teachLayer.copies.length,
      landEdges: this.landEdges.counts(),
      plotEdges: this.plotEdges.edgeCount(),
      exploreCount: this.drawnDescriptors.filter((descriptor) => descriptor.actionType === ActionType.Explore).length,
      plates: Object.entries(layers).flatMap(([name, layer]) =>
        layer.copies.map((copy, index) => ({
          layer: name,
          x: copy.x,
          z: copy.z,
          scale: copy.scale,
          ...this.clearance(layer, index),
        })),
      ),
    };
  }

  private clearance(layer: HighlightRenderLayer, copyIndex: number): { lowest: number; highest: number } {
    const positions = layer.mesh.geometry.getAttribute("position");
    const index = layer.mesh.geometry.getIndex();
    const perCopy = this.plate.getIndex()?.count ?? 0;
    if (!index) throw new Error("A lit plate has no faces to measure");
    let lowest = Infinity;
    let highest = -Infinity;
    for (let corner = copyIndex * perCopy; corner < (copyIndex + 1) * perCopy; corner += 3) {
      const [a, b, c] = [0, 1, 2].map((offset) =>
        new Vector3().fromBufferAttribute(positions, index.getX(corner + offset)),
      );
      for (let u = 0; u <= FACE_STEPS; u++)
        for (let v = 0; v <= FACE_STEPS - u; v++) {
          const point = a
            .clone()
            .multiplyScalar(1 - (u + v) / FACE_STEPS)
            .addScaledVector(b, u / FACE_STEPS)
            .addScaledVector(c, v / FACE_STEPS);
          const above = point.y - this.terrain.sampleSurface(point.x, point.z).height;
          lowest = Math.min(lowest, above);
          highest = Math.max(highest, above);
        }
    }
    return { lowest, highest };
  }

  public dispose(): void {
    this.highlightTimeline?.kill();
    this.highlightTimeline = null;
    this.reachEdges.dispose();
    [this.reachLayer, this.endpointLayer, this.frontierLayer, this.teachLayer].forEach((layer) => {
      if (layer.mesh.parent) {
        layer.mesh.parent.remove(layer.mesh);
      }
      layer.material.dispose();
      layer.mesh.geometry.dispose();
    });
    this.landEdges.dispose();
    this.plotEdges.dispose();
  }
}
