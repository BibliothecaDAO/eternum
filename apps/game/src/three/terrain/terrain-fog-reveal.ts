import { toRenderHex } from "../world-origin";
import { DataTexture, FloatType, NearestFilter, RGBAFormat, Vector4 } from "three";
import {
  Fn,
  If,
  bool,
  float,
  mx_noise_float,
  smoothstep,
  normalWorldGeometry,
  positionWorld,
  texture,
  uniform,
  vec2,
} from "three/tsl";
import type TextureNode from "three/src/nodes/accessors/TextureNode.js";
import type Node from "three/src/nodes/core/Node.js";
import type NodeMaterial from "three/src/materials/nodes/NodeMaterial.js";

import { terrainCellKey, terrainHexToWorld, type TerrainWorldCoordinate } from "./terrain-coordinates";
import { nearestHexLocalPosition } from "./terrain-hex-node";

const TERRAIN_FOG_REVEAL_DURATION_SECONDS = 0.48;

interface Reveal {
  col: number;
  row: number;
  start: number;
  direction: readonly [number, number];
}

export interface LandSweep {
  centre: TerrainWorldCoordinate;
  reach: number;
  seconds: number;
}

const SWEPT_TILE_SECONDS = 0.5;
const HELD_UNTIL_THE_SWEEP = 1e9;

/** Transient presentation only: one record per newly explored hex, uploaded on start/end, never each frame. */
export class TerrainFogReveal {
  private readonly reveals = new Map<string, Reveal>();
  private readonly held = new Map<string, { col: number; row: number }>();
  private sweep: (LandSweep & { start: number }) | null = null;
  private stale = false;
  /** Who waits, by cell, for its reveal to clear half its fog: when its explored ground reads as explored. */
  private readonly waiting = new Map<string, Array<() => void>>();
  readonly clock = uniform(0);
  readonly count = uniform(0);
  readonly bounds = uniform(new Vector4(0, 0, 1, 1));
  readonly map = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
  private reducedMotion = false;

  constructor() {
    this.map.name = "terrain-exploration-reveals";
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.generateMipmaps = false;
    this.map.needsUpdate = true;
  }

  get size(): number {
    return this.reveals.size;
  }

  has(col: number, row: number): boolean {
    return this.reveals.has(terrainCellKey(col, row));
  }

  start(col: number, row: number, direction: readonly [number, number]): void {
    const key = terrainCellKey(col, row);
    if (this.reducedMotion) {
      this.cleared(key);
      return;
    }
    if (this.reveals.has(key)) return;
    this.held.delete(key);
    this.reveals.set(key, { col, row, direction, start: this.clock.value });
    this.upload();
  }

  hold(col: number, row: number): void {
    const key = terrainCellKey(col, row);
    if (this.held.has(key)) return;
    this.held.set(key, { col, row });
    this.stale = true;
  }

  releaseHeld(col: number, row: number): void {
    if (this.held.delete(terrainCellKey(col, row))) this.stale = true;
  }

  sweepHeld(sweep: LandSweep): void {
    this.sweep = { ...sweep, start: this.clock.value };
    this.upload();
  }

  flush(): void {
    if (this.held.size === 0) this.sweep = null;
    if (this.stale || this.held.size > 0) this.upload();
  }

  /**
   * Calls `shown` once the cell's reveal has cleared half its fog: each patch of fog clears at its own moment across the
   * reveal (createFogDissolveThreshold), half of them by its middle. A cell whose reveal is still queued is told once
   * it has started and reached its middle.
   */
  whenHalfClear(col: number, row: number, shown: () => void): void {
    const key = terrainCellKey(col, row);
    this.waiting.set(key, [...(this.waiting.get(key) ?? []), shown]);
    const reveal = this.reveals.get(key);
    if (!reveal) return;
    if (this.clock.value - reveal.start >= TERRAIN_FOG_REVEAL_DURATION_SECONDS / 2) this.cleared(key);
  }

  update(deltaSeconds: number): void {
    this.clock.value += Math.max(0, deltaSeconds);
    let changed = false;
    this.reveals.forEach((reveal, key) => {
      const elapsed = this.clock.value - reveal.start;
      if (elapsed >= TERRAIN_FOG_REVEAL_DURATION_SECONDS / 2) this.cleared(key);
      if (elapsed < TERRAIN_FOG_REVEAL_DURATION_SECONDS) return;
      this.reveals.delete(key);
      changed = true;
    });
    if (changed) this.upload();
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    if (!reduced || this.reveals.size === 0) return;
    this.reveals.clear();
    this.clearAllWaiting();
    this.upload();
  }

  burn(at: Node<"vec2">) {
    return Fn(() => {
      const heat = vec2(0).toVar();
      If(this.count.greaterThan(0), () => {
        const local = nearestHexLocalPosition(at);
        const { inside, cell } = fogRevealCellAt(this.bounds, at.sub(local), (uv) => texture(this.map, uv));
        If(inside.and(cell.w.greaterThan(0)), () => {
          const progress = this.clock.sub(cell.x).div(cell.w);
          const front = createFogDissolveThreshold(at, local, cell.yz);
          const ahead = front.sub(progress);
          const fire = smoothstep(0.24, 0, ahead.abs()).mul(smoothstep(0, 0.12, progress));
          heat.assign(vec2(fire, smoothstep(-0.02, 0.04, ahead)));
        });
      });
      return heat;
    })();
  }

  applyToMaterial(material: NodeMaterial): void {
    material.maskNode = Fn(() => {
      const visible = bool(true).toVar();
      If(this.count.greaterThan(0), () => {
        // Frontier walls sit exactly on a shared edge. Bias into their owning hex
        // so floating-point ties cannot expose wall fragments before the reveal.
        const wall = normalWorldGeometry.y.abs().lessThan(0.1).select(float(0.001), float(0));
        const samplePosition = positionWorld.xz.sub(normalWorldGeometry.xz.mul(wall));
        const local = nearestHexLocalPosition(samplePosition);
        const center = samplePosition.sub(local);
        const { inside, cell: reveal } = fogRevealCellAt(this.bounds, center, (uv) => texture(this.map, uv));
        If(inside, () => {
          If(reveal.w.greaterThan(0), () => {
            const progress = this.clock.sub(reveal.x).div(reveal.w).clamp(0, 1);
            const arrival = createFogDissolveThreshold(samplePosition, local, reveal.yz);
            visible.assign(progress.greaterThanEqual(arrival));
          });
        });
      });
      return visible;
    })();
    material.maskShadowNode = bool(true);
  }

  clear(): void {
    this.reveals.clear();
    this.clearAllWaiting();
    this.upload();
  }

  /** The cell's fog is half clear, or gone at once: whoever waits on it is told. */
  private cleared(key: string): void {
    const waiting = this.waiting.get(key);
    if (!waiting) return;
    this.waiting.delete(key);
    waiting.forEach((shown) => shown());
  }

  private clearAllWaiting(): void {
    [...this.waiting.keys()].forEach((key) => this.cleared(key));
  }

  dispose(): void {
    this.held.clear();
    this.clear();
    this.map.dispose();
  }

  private upload(): void {
    this.stale = false;
    this.count.value = this.reveals.size + this.held.size;
    if (this.count.value === 0) return;
    const cells = [
      ...Array.from(this.held.values(), (cell) => this.sweptCell(cell)),
      ...Array.from(this.reveals.values(), (cell) => ({ ...cell, seconds: TERRAIN_FOG_REVEAL_DURATION_SECONDS })),
    ];
    const minCol = cells.reduce((least, cell) => Math.min(least, cell.col), Infinity);
    const minRow = cells.reduce((least, cell) => Math.min(least, cell.row), Infinity);
    const width = cells.reduce((most, cell) => Math.max(most, cell.col), -Infinity) - minCol + 1;
    const height = cells.reduce((most, cell) => Math.max(most, cell.row), -Infinity) - minRow + 1;
    if (width > 1024 || height > 1024) throw new Error("Exploration reveal exceeds the resident terrain window");
    if (this.map.image.width !== width || this.map.image.height !== height) this.map.dispose();
    const data = new Float32Array(width * height * 4);
    for (const cell of cells) {
      const offset = ((cell.row - minRow) * width + cell.col - minCol) * 4;
      data.set([cell.start, cell.direction[0], cell.direction[1], cell.seconds], offset);
    }
    // The shader finds each fragment's hex from its drawn position, so the reveal map is placed in render hexes.
    const renderMin = toRenderHex(minCol, minRow);
    this.bounds.value.set(renderMin.col, renderMin.row, width, height);
    this.map.image = { data, width, height };
    this.map.needsUpdate = true;
  }

  private sweptCell({ col, row }: { col: number; row: number }): Reveal & { seconds: number } {
    const at = terrainHexToWorld(col, row);
    const away = this.sweep ? { x: at.x - this.sweep.centre.x, z: at.z - this.sweep.centre.z } : { x: 1, z: 0 };
    const distance = Math.hypot(away.x, away.z);
    const direction = distance > 0 ? ([away.x / distance, away.z / distance] as const) : ([1, 0] as const);
    const start = this.sweep
      ? this.sweep.start + Math.min(1, distance / this.sweep.reach) * this.sweep.seconds
      : HELD_UNTIL_THE_SWEEP;
    return { col, row, direction, start, seconds: SWEPT_TILE_SECONDS };
  }
}

export function fogRevealCellAt(
  bounds: Node<"vec4">,
  centre: Node<"vec2">,
  read: (uv: Node<"vec2">) => TextureNode,
): { inside: Node<"bool">; cell: Node<"vec4"> } {
  const row = centre.y.div(1.5).round();
  const col = centre.x.div(Math.sqrt(3)).add(row.mod(2).abs().mul(0.5)).round();
  const uv = vec2(col, row).sub(bounds.xy).add(0.5).div(bounds.zw);
  return { inside: uv.greaterThanEqual(0).all().and(uv.lessThan(1).all()), cell: read(uv).level(float(0)) };
}

function createFogDissolveThreshold(
  worldXZ: Node<"vec2">,
  local: Node<"vec2">,
  direction: Node<"vec2">,
): Node<"float"> {
  const distance = local.dot(direction).add(1).mul(0.5).clamp(0, 1);
  // Fixed world-space noise gives each patch one arrival time: wisps disappear
  // monotonically instead of swimming back across already revealed ground.
  const billows = mx_noise_float(worldXZ.mul(3.2)).mul(0.5).add(0.5).clamp(0, 1);
  const wisps = mx_noise_float(worldXZ.mul(vec2(11, 5.5)).add(vec2(17.3, 8.9)))
    .mul(0.5)
    .add(0.5)
    .clamp(0, 1);
  // The bounded threshold (0.04..0.96) guarantees full coverage at the start
  // and no surviving fragments when the reveal record expires.
  return distance.mul(0.42).add(billows.mul(0.38)).add(wisps.mul(0.12)).add(0.04);
}

export function resolveFogRevealDirection(
  target: { col: number; row: number },
  source: { col: number; row: number } | undefined,
  frontierDirection: readonly [number, number],
): readonly [number, number] {
  const to = terrainHexToWorld(target.col, target.row);
  const from = source ? terrainHexToWorld(source.col, source.row) : null;
  const dx = from ? to.x - from.x : -frontierDirection[0];
  const dz = from ? to.z - from.z : -frontierDirection[1];
  const length = Math.hypot(dx, dz);
  return length > 0 ? [dx / length, dz / length] : [1, 0];
}
