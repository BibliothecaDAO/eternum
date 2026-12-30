import { hideUntilPlay, setLayerVisible } from "../first-draw-steps";
import { Aura } from "@/three/managers/aura";
import { HoverHexManager, type HoverVisualMode } from "@/three/managers/hover-hex-manager";
import { interactiveHexMaterial } from "@/three/shaders/border-hex-material";
import { PerformanceMonitor } from "@/three/utils/performance-monitor";
import * as THREE from "three";
import type { MeshBasicNodeMaterial } from "three/webgpu";
import { hexKey } from "../utils/hex-lattice";
import { WORLD_HEX_SPACE, type HexSpace } from "../utils/utils";
import { attribute, positionLocal, uniform } from "three/tsl";
import { plotLookOn, type HoverVisualPalette, type PlotLook } from "./worldmap-interaction-palette";
import { BiomeType, type HexPosition } from "@bibliothecadao/types";
import { HEX_SIZE } from "@/three/constants";
import { createFilledHexagonOverlayGeometry } from "@/three/geometry/hexagon-geometry";

import { FLAT_TERRAIN_SURFACE, type TerrainSurface } from "@/three/terrain/terrain-surface";

/** The band floats just above the sampled ground so relief cannot swallow it. */
const INTERACTIVE_HEX_SURFACE_OFFSET = 0.03;
const INTERACTIVE_PICK_Y = 0;
const RAY_PARALLEL_EPSILON = 1e-6;

type InteractiveHexHoverVisualMode = HoverVisualMode;

const plotBandShape = (look: PlotLook, placing = false): THREE.BufferGeometry =>
  (placing
    ? createFilledHexagonOverlayGeometry(HEX_SIZE * 0.965, HEX_SIZE * 0.905, look)
    : createFilledHexagonOverlayGeometry(HEX_SIZE * 0.2, HEX_SIZE * 0.15, {
        fill: [look.fill[0], look.fill[1], look.fill[2], 0.42],
        rim: [look.rim[0], look.rim[1], look.rim[2], 0.85],
      })
  ).rotateX(-Math.PI / 2);

export class InteractiveHexManager {
  private scene: THREE.Scene;
  // Store all interactive hexes
  private readonly allHexes: Map<string, HexPosition> = new Map();
  private readonly hexBuckets: Map<string, Map<string, HexPosition>> = new Map();
  // Store only currently visible hexes for the current chunk
  private readonly visibleHexes: Map<string, HexPosition> = new Map();
  private readonly band: THREE.Mesh;
  private readonly plotScale = uniform(1);
  private placing = false;
  private bandShape = plotBandShape(plotLookOn(BiomeType.Grassland));
  private hoverAura: Aura;
  private hoverHexManager: HoverHexManager;
  private readonly instanceMaterial: MeshBasicNodeMaterial;
  private position = new THREE.Vector3();
  private pickIntersection = new THREE.Vector3();
  private showAura: boolean = true;
  private useRimLighting: boolean = true; // New feature flag
  private readonly bucketSize = 16;
  private isRenderingAllHexes = false;
  private surfaceVisible = true;
  private bareHexes: Set<string> = new Set();
  private litHexes: ReadonlySet<string> = new Set();

  constructor(
    scene: THREE.Scene,
    private readonly terrain: TerrainSurface = FLAT_TERRAIN_SURFACE,
    /** The owning scene's hex space: the world map's floating origin, or the local realm scene's own lattice. */
    private readonly space: HexSpace = WORLD_HEX_SPACE,
  ) {
    this.scene = scene;
    this.hoverAura = new Aura();
    this.hoverHexManager = new HoverHexManager(scene, terrain);
    this.instanceMaterial = interactiveHexMaterial.clone();
    this.instanceMaterial.positionNode = positionLocal.mul(this.plotScale).add(attribute("plotCenter", "vec3"));
    this.band = new THREE.Mesh(this.plotGeometry([]), this.instanceMaterial);
    hideUntilPlay(this.band);
    this.band.frustumCulled = false;
    this.band.raycast = () => {};
    scene.add(this.band);
  }

  public setAuraVisibility(visible: boolean) {
    this.showAura = visible;
    if (!visible) {
      this.clearHover();
    }
  }

  public toggleAura() {
    this.setAuraVisibility(!this.showAura);
  }

  public isAuraVisible(): boolean {
    return this.showAura;
  }

  /**
   * Toggle between rim lighting and classic aura hover effects
   */
  public setRimLighting(enabled: boolean) {
    this.useRimLighting = enabled;
    this.clearHover();
  }

  public clearHover(): void {
    if (this.hoverAura.isInScene(this.scene)) {
      this.hoverAura.removeFromScene(this.scene);
    }
    this.hoverHexManager.hideHover();
  }

  public toggleRimLighting() {
    this.setRimLighting(!this.useRimLighting);
  }

  public isRimLightingEnabled(): boolean {
    return this.useRimLighting;
  }

  /**
   * Set hover effect colors (for rim lighting mode)
   */
  public setHoverColors(baseColor: THREE.Color, rimColor: THREE.Color) {
    this.hoverHexManager.setHoverColor(baseColor, rimColor);
  }

  /**
   * Set hover effect intensity (0.0 to 1.0)
   */
  public setHoverIntensity(intensity: number) {
    this.hoverHexManager.setHoverIntensity(intensity);
  }

  public setSurfaceVisibility(visible: boolean) {
    this.surfaceVisible = visible;
    if (!visible) this.drawBands([]);
  }

  public setHoverVisualMode(mode: InteractiveHexHoverVisualMode) {
    this.hoverHexManager.setVisualMode(mode);
  }

  public applyHoverPalette(palette: HoverVisualPalette) {
    this.hoverHexManager.applyHoverPalette(palette);
  }

  public applyPlotLook(look: PlotLook, placing = false): void {
    this.bandShape.dispose();
    this.placing = placing;
    this.plotScale.value = 1;
    this.bandShape = plotBandShape(look, placing);
    this.applyHoverPalette(look.hover);
  }

  public setBandBare(hexCoords: HexPosition, bare: boolean): void {
    const key = hexKey(hexCoords);
    if (bare) this.bareHexes.add(key);
    else this.bareHexes.delete(key);
  }

  public leaveToLight(hexes: readonly HexPosition[]): void {
    if (hexes.length === 0 && this.litHexes.size === 0) return;
    this.litHexes = new Set(hexes.map(hexKey));
    if (this.isRenderingAllHexes) this.renderAllHexes();
    else this.renderHexes();
  }

  private hasBand(hex: HexPosition): boolean {
    const key = hexKey(hex);
    return !this.bareHexes.has(key) && !this.litHexes.has(key);
  }

  public isHexInteractive(hexCoords: HexPosition): boolean {
    const key = hexKey(hexCoords);
    return this.isRenderingAllHexes ? this.allHexes.has(key) : this.visibleHexes.has(key);
  }

  /** Where something stands on a hex: its centre, on the terrain's surface. */
  public surfacePosition(hexCoords: { col: number; row: number }): THREE.Vector3 {
    const position = this.space.positionForHex(hexCoords);
    position.y = this.surfaceY(position.x, position.z);
    return position;
  }

  public setCameraView(cameraView: number) {
    this.hoverHexManager.setCameraView(cameraView);
  }

  /** Lights the hovered tile's band, or none. */
  public showHover(hexCoords: { col: number; row: number } | null): void {
    if (!hexCoords || !this.showAura) {
      this.clearHover();
      return;
    }
    const { x, z } = this.surfacePosition(hexCoords);
    if (this.useRimLighting) {
      this.hoverHexManager.showHover(x, z);
      if (this.hoverAura.isInScene(this.scene)) {
        this.hoverAura.removeFromScene(this.scene);
      }
      return;
    }
    this.hoverAura.setPosition(x, 0.3, z);
    if (!this.hoverAura.isInScene(this.scene)) {
      this.hoverAura.addToScene(this.scene);
    }
    this.hoverHexManager.hideHover();
  }

  /** The interactive tile whose ground the pointer's ray meets, or null where it meets none. */
  public pick(raycaster: THREE.Raycaster): { hexCoords: { col: number; row: number }; position: THREE.Vector3 } | null {
    const picked = this.pickHexFromRaycaster(raycaster);
    return picked && { hexCoords: picked.hexCoords, position: picked.position.clone() };
  }

  private getBucketKey(hex: HexPosition): string {
    return hexKey({ col: Math.floor(hex.col / this.bucketSize), row: Math.floor(hex.row / this.bucketSize) });
  }

  // Add hex to the global collection of all interactive hexes
  addHex(hex: HexPosition) {
    const key = hexKey(hex);
    if (this.allHexes.has(key)) return;

    this.allHexes.set(key, hex);
    const bucketKey = this.getBucketKey(hex);
    const bucket = this.hexBuckets.get(bucketKey);
    if (bucket) bucket.set(key, hex);
    else this.hexBuckets.set(bucketKey, new Map([[key, hex]]));
  }

  // Filter visible hexes for the current chunk
  updateVisibleHexes(startRow: number, startCol: number, width: number, height: number) {
    this.visibleHexes.clear();

    // Calculate chunk boundaries
    const halfWidth = Math.max(0, width) / 2;
    const halfHeight = Math.max(0, height) / 2;
    const minCol = startCol - halfWidth;
    const maxCol = startCol + halfWidth;
    const minRow = startRow - halfHeight;
    const maxRow = startRow + halfHeight;

    const minBucketCol = Math.floor(minCol / this.bucketSize);
    const maxBucketCol = Math.floor(maxCol / this.bucketSize);
    const minBucketRow = Math.floor(minRow / this.bucketSize);
    const maxBucketRow = Math.floor(maxRow / this.bucketSize);

    for (let bucketCol = minBucketCol; bucketCol <= maxBucketCol; bucketCol++) {
      for (let bucketRow = minBucketRow; bucketRow <= maxBucketRow; bucketRow++) {
        this.hexBuckets.get(hexKey({ col: bucketCol, row: bucketRow }))?.forEach((hex, key) => {
          if (hex.col >= minCol && hex.col <= maxCol && hex.row >= minRow && hex.row <= maxRow) {
            this.visibleHexes.set(key, hex);
          }
        });
      }
    }

    // Render only the visible hexes
    this.renderHexes();
  }

  // Clear all interactive hexes (e.g., when resetting the world)
  clearHexes() {
    this.allHexes.clear();
    this.visibleHexes.clear();
    this.hexBuckets.clear();
    this.bareHexes.clear();
    this.isRenderingAllHexes = false;
    this.drawBands([]);
  }

  // For backward compatibility with Hexception scene
  // Renders all hexes in the allHexes collection
  renderAllHexes() {
    this.isRenderingAllHexes = true;
    PerformanceMonitor.begin("renderAllHexes");
    this.drawBands(this.allHexes.values());
    PerformanceMonitor.end("renderAllHexes");
  }

  renderHexes() {
    this.isRenderingAllHexes = false;
    PerformanceMonitor.begin("renderHexes");
    this.drawBands(this.visibleHexes.values());
    PerformanceMonitor.end("renderHexes");
  }

  private drawBands(hexes: Iterable<HexPosition>): void {
    const open = this.surfaceVisible
      ? [...hexes].filter((hex) => this.hasBand(hex)).map((hex) => this.space.positionForHex(hex))
      : [];
    setLayerVisible(this.band, open.length > 0);
    this.band.geometry.dispose();
    this.band.geometry = this.plotGeometry(open);
  }

  private plotGeometry(open: readonly THREE.Vector3[]) {
    const centers = new THREE.InstancedBufferAttribute(new Float32Array(open.length * 3), 3);
    open.forEach(({ x, z }, i) => centers.setXYZ(i, x, this.surfaceY(x, z), z));
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.instanceCount = open.length;
    geometry.setIndex(this.bandShape.getIndex());
    geometry.setAttribute("position", this.bandShape.getAttribute("position"));
    geometry.setAttribute("color", this.bandShape.getAttribute("color"));
    geometry.setAttribute("plotCenter", centers);
    return geometry;
  }

  pulsePlots(reducedMotion: boolean): void {
    this.plotScale.value = this.placing || reducedMotion ? 1 : 1 + 0.1 * Math.sin((performance.now() * Math.PI) / 1400);
  }

  update(deltaTime: number = 0) {
    this.hoverAura.rotate();
    this.hoverHexManager.update(deltaTime);
  }

  private pickHexFromRaycaster(
    raycaster: THREE.Raycaster,
  ): { hexCoords: { col: number; row: number }; position: THREE.Vector3 } | null {
    const ray = raycaster.ray;
    if (Math.abs(ray.direction.y) < RAY_PARALLEL_EPSILON) return null;
    const t = (INTERACTIVE_PICK_Y - ray.origin.y) / ray.direction.y;
    if (!Number.isFinite(t) || t < 0) return null;
    this.pickIntersection.copy(ray.direction).multiplyScalar(t).add(ray.origin);
    return this.resolveHexFromPoint(this.pickIntersection);
  }

  private surfaceY(x: number, z: number): number {
    return this.terrain.sampleHeight(x, z) + INTERACTIVE_HEX_SURFACE_OFFSET;
  }

  private resolveHexFromPoint(point: THREE.Vector3) {
    const hexCoords = this.space.hexForPosition(point);
    if (!this.isHexInteractive(hexCoords)) {
      return null;
    }

    this.space.positionForHexInto(hexCoords.col, hexCoords.row, this.position);
    this.position.y = this.surfaceY(this.position.x, this.position.z);

    return { hexCoords, position: this.position };
  }

  public destroy(): void {
    this.scene.remove(this.band);
    this.band.geometry.dispose();
    this.bandShape.dispose();

    // Clean up hover effects
    if (this.hoverAura.isInScene(this.scene)) {
      this.hoverAura.removeFromScene(this.scene);
    }
    this.hoverHexManager.dispose();
    this.instanceMaterial.dispose();

    // Clear hex collections
    this.allHexes.clear();
    this.visibleHexes.clear();
    this.hexBuckets.clear();
  }
}
