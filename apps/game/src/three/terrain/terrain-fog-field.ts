import { MAP_MARKS } from "../map-marks";
import { BASALT_BLOCK_RADIUS } from "./terrain-basalt";
import { mistAnimationTime as time } from "../effects/endgame/state";
import {
  ClampToEdgeWrapping,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  UnsignedByteType,
  Vector3,
  Vector4,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import type TextureNode from "three/src/nodes/accessors/TextureNode.js";
import type UniformNode from "three/src/nodes/core/UniformNode.js";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn,
  If,
  cameraPosition,
  color,
  float,
  fwidth,
  mix,
  mx_noise_float,
  positionWorld,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

import type { LayerPlace } from "@bibliothecadao/types";
import { terrainCellKey } from "./terrain-coordinates";
import { deepBeyondEdge, DEEP_FLOOR, type DeepFloorUniforms } from "./deep-floor-material";
import { beyondBlitzEdge, BLITZ_EDGE_DARKEN, blitzEdgeUniforms, type BlitzEdgeUniforms } from "./blitz-edge";
import { settledGraphics } from "../render-profile";
import { MAP_RINGS, stepsToTheDark } from "./map-rings";
import { rollingMist, shadowInMist, mistBankAt, mistTileLine, setMistMotion, showMistOf } from "./terrain-mist-node";
import { nearestHexLocalPosition, terrainHexEdgeDistance } from "./terrain-hex-node";
import {
  buildTerrainFogMask,
  isSameTerrainFogMaskLayout,
  resolveTerrainFogInfluence,
  resolveTerrainFogMaskLayout,
  writeTerrainFogMaskRegion,
  type TerrainFogMask,
  type TerrainFogMaskBounds,
  type TerrainFogMaskLayout,
} from "./terrain-fog-mask";
import { TERRAIN_DEEP_FOG_OPACITY, type TerrainFogStyle } from "./terrain-fog-style";
import { TERRAIN_GROUND_HEIGHT } from "./terrain-surface";
import type { TerrainShroudInstance } from "./terrain-types";
import { WORLD_FOG } from "./terrain-world-fog";

export const TERRAIN_FOG_CELL_CAPACITY = 12_288;
import { TerrainFogReveal, resolveFogRevealDirection, type LandSweep } from "./terrain-fog-reveal";
import type NodeMaterial from "three/src/materials/nodes/NodeMaterial.js";

export interface TerrainFogFieldStats {
  activeReveals: number;
  frontierInstances: number;
  instances: number;
  maskBytes: number;
  maskHeight: number;
  maskWidth: number;
  triangles: number;
}

export interface TerrainFogMaskMetrics {
  /** Whole-window mask builds: the fog window moved, or the first fog appeared. */
  fullRebuilds: number;
  /** Sub-rect writes: a changed page re-rasterised only its own area. */
  pageWrites: number;
  texelsWritten: number;
}

interface FogMaterialSet {
  bounds: ReturnType<typeof createFogBounds>;
  streaming: UniformNode<"float", number>;
  clarity: UniformNode<"float", number>;
  material: MeshBasicNodeMaterial;
  maskTexture: TextureNode;
  mistStrength: UniformNode<"float", number>;
  motionStrength: UniformNode<"float", number>;
  ethereal: UniformNode<"float", number>;
  beyond: UniformNode<"float", number>;
}

const FOG_MESH_NAME = "terrain-exploration-fog-field";
// Fog owns the logical unknown-tile surface; real terrain draws over this background at any elevation.
const FOG_PLANE_HEIGHT = TERRAIN_GROUND_HEIGHT;

/**
 * One background covers unknown and unloaded ground; explored geometry replaces it in the opaque pass.
 * A commit rebuilds the whole coverage mask only when the fog window moves and otherwise re-rasterises the sub-rects the
 * changed pages touched.
 */
export class TerrainFogField {
  readonly object3d = new Group();
  private textureData = new Uint8Array(1);
  private maskTexture = createFogMaskTexture(this.textureData, 1, 1);
  private maskTextureHeight = 1;
  private maskTextureWidth = 1;
  private readonly materials: FogMaterialSet;
  private streaming = false;
  private readonly banks = settledGraphics()?.profile.paintedNoise ? [] : [mistBank(0.45), mistBank(1.25)];
  private readonly fogMesh: ReturnType<typeof createFogMesh>;
  private readonly pages = new Map<string, readonly TerrainShroudInstance[]>();
  private readonly renderedInstances = new Map<string, TerrainShroudInstance>();
  private readonly reveal = new TerrainFogReveal();
  private readonly queuedReveals = new Map<string, readonly [number, number]>();
  private readonly dirtyRegions: TerrainFogMaskBounds[] = [];
  private readonly metrics: TerrainFogMaskMetrics = { fullRebuilds: 0, pageWrites: 0, texelsWritten: 0 };
  private mask: TerrainFogMask | null = null;
  private frontierInstances = 0;
  private landLifted = false;

  readonly focus = uniform(new Vector4());
  constructor(deepFloor: DeepFloorUniforms = DEEP_FLOOR, blitzEdge: BlitzEdgeUniforms = blitzEdgeUniforms()) {
    this.materials = createFogMaterial(this.focus, this.reveal, this.maskTexture, deepFloor, blitzEdge);
    this.fogMesh = createFogMesh(this.materials.material);
    this.object3d.name = "terrain-exploration-fog-field";
    this.object3d.add(this.fogMesh);
  }

  enableStreaming(): void {
    this.streaming = true;
    this.materials.streaming.value = 1;
    this.publishWorldFog();
    this.fogMesh.position.set(0, FOG_PLANE_HEIGHT, 0);
    const cameraWorldPosition = new Vector3();
    this.fogMesh.onBeforeRender = (_renderer, _scene, camera) => {
      if (!(camera instanceof PerspectiveCamera)) return;
      // Million-unit triangles lose depth precision and intermittently cover resident ground while panning.
      camera.getWorldPosition(cameraWorldPosition);
      this.fogMesh.position.set(cameraWorldPosition.x, FOG_PLANE_HEIGHT, cameraWorldPosition.z);
      this.fogMesh.scale.setScalar(camera.far * 2 + 4);
      this.fogMesh.updateMatrixWorld();
    };
    this.fogMesh.visible = true;
  }

  setSurfacePresentation(presentation: "world" | "ethereal"): void {
    this.materials.ethereal.value = presentation === "ethereal" ? 1 : 0;
  }

  setLayerMist(place: LayerPlace | null): void {
    showMistOf(place ?? "surface");
    this.materials.beyond.value = place === "deep" ? 1 : 0;
  }

  setReducedMotion(reduced: boolean): void {
    this.reveal.setReducedMotion(reduced);
  }

  sweepLand(sweep: LandSweep): void {
    this.reveal.sweepHeld(sweep);
  }

  setLandLifted(lifted: boolean): void {
    if (lifted === this.landLifted) return;
    this.landLifted = lifted;
    if (!lifted) return;
    this.pages.forEach((instances, pageKey) => this.setPage(pageKey, instances));
    this.commit();
  }

  setPage(pageKey: string, shroud: readonly TerrainShroudInstance[]): void {
    const instances = this.landLifted ? shroud.filter((instance) => !instance.coversLand) : shroud;
    const previous = this.pages.get(pageKey) ?? [];
    const nextByKey = new Map(instances.map((instance) => [instanceKey(instance), instance]));
    previous.forEach((instance) => {
      if (!nextByKey.has(instanceKey(instance))) this.releasePageCell(instance);
    });
    instances.forEach((instance) => this.renderPageCell(instance));
    this.pages.set(pageKey, instances);
    requireFogCapacity(this.renderedInstances.size);
    this.markDirty(resolveChangedFogCells(previous, nextByKey));
  }

  removePage(pageKey: string): void {
    this.setPage(pageKey, []);
    this.pages.delete(pageKey);
  }

  /** Applies the page changes since the last commit; `preparedMask` is adopted only if it fits the new window. */
  commit(preparedMask: TerrainFogMask | null = null): void {
    this.reveal.flush();
    const layout = resolveTerrainFogMaskLayout(this.renderedInstances.values());
    if (!layout) {
      this.mask = null;
      this.dirtyRegions.length = 0;
      this.textureData.fill(0);
      this.maskTexture.needsUpdate = true;
      this.fogMesh.visible = this.streaming;
      this.publishWorldFog();
      return;
    }
    if (this.mask && isSameTerrainFogMaskLayout(this.mask, layout)) this.writeDirtyRegions(this.mask);
    else this.rebuildMask(layout, preparedMask);
    this.uploadFogMask();
  }

  /** The cells the next commit will render for these incoming pages, including cells held back by pending reveals. */
  resolveIncomingFogCells(instances: readonly TerrainShroudInstance[]): TerrainShroudInstance[] {
    const incoming = new Map(instances.map((instance) => [instanceKey(instance), instance]));
    this.queuedReveals.forEach((_direction, key) => retainFogCell(incoming, this.renderedInstances, key));
    requireFogCapacity(incoming.size);
    return Array.from(incoming.values());
  }

  requiresMaskRebuild(instances: readonly TerrainShroudInstance[]): boolean {
    const layout = resolveTerrainFogMaskLayout(instances);
    return layout !== null && (!this.mask || !isSameTerrainFogMaskLayout(this.mask, layout));
  }

  queueReveal(col: number, row: number, source?: { col: number; row: number }): void {
    const key = terrainCellKey(col, row);
    const instance = this.renderedInstances.get(key);
    if (instance)
      this.queuedReveals.set(key, resolveFogRevealDirection({ col, row }, source, instance.frontierDirection));
  }

  cancelReveals(): void {
    this.queuedReveals.clear();
    this.reveal.clear();
  }

  /**
   * Calls `shown` once the cell's explored ground reads as explored: half its fog cleared by its reveal, queued or
   * running; at once when it has none.
   */
  whenRevealed(col: number, row: number, shown: () => void): void {
    if (!this.queuedReveals.has(terrainCellKey(col, row)) && !this.reveal.has(col, row)) return shown();
    this.reveal.whenHalfClear(col, row, shown);
  }

  applyRevealToMaterial(material: NodeMaterial): void {
    this.reveal.applyToMaterial(material);
    if (!material.outputNode) return;
    const { bounds, maskTexture, beyond, ethereal } = this.materials;
    const uv = positionWorld.xz.sub(bounds.xy).div(bounds.zw);
    const cover = maskTexture.sample(vec2(uv.x, uv.y.oneMinus())).r.mul(beyond.max(ethereal).oneMinus());
    material.outputNode = sinkingShore(material.outputNode as Node<"vec4">, cover);
  }

  updateAnimation(deltaSeconds: number): void {
    this.reveal.update(deltaSeconds);
    if (!this.streaming) return;
    const dark = MAP_RINGS.on.value > 0;
    for (const sheet of this.banks) {
      if (dark && !sheet.parent) this.object3d.add(sheet);
      if (!dark && sheet.parent) sheet.removeFromParent();
    }
    WORLD_FOG.follow(this.reveal);
  }

  setStyle(style: TerrainFogStyle): void {
    this.materials.clarity.value = style === "clear" ? 1 : 0;
  }

  setQuality(motionStrength: number, mistStrength: number): void {
    this.materials.motionStrength.value = clampUnit(motionStrength);
    this.materials.mistStrength.value = clampUnit(mistStrength);
    setMistMotion(clampUnit(motionStrength));
  }

  getStats(): TerrainFogFieldStats {
    return {
      activeReveals: this.reveal.size,
      frontierInstances: this.frontierInstances,
      instances: this.renderedInstances.size,
      maskBytes: this.mask ? this.textureData.byteLength : 0,
      maskHeight: this.mask?.height ?? 0,
      maskWidth: this.mask?.width ?? 0,
      triangles: this.fogMesh.visible ? this.object3d.children.length * 2 : 0,
    };
  }

  getMetrics(): TerrainFogMaskMetrics {
    return { ...this.metrics };
  }

  dispose(): void {
    for (const sheet of this.banks) {
      sheet.geometry.dispose();
      sheet.material.dispose();
    }
    this.fogMesh.geometry.dispose();
    this.materials.material.dispose();
    if (this.streaming) WORLD_FOG.release(this.maskTexture);
    this.maskTexture.dispose();
    this.reveal.dispose();
    this.queuedReveals.clear();
    this.pages.clear();
    this.renderedInstances.clear();
    this.dirtyRegions.length = 0;
    this.object3d.clear();
    this.mask = null;
  }

  private renderPageCell(instance: TerrainShroudInstance): void {
    const key = instanceKey(instance);
    this.releaseRenderedCell(instance);
    this.renderedInstances.set(key, instance);
    if (instance.coversLand) this.reveal.hold(instance.col, instance.row);
    if (instance.frontier) this.frontierInstances += 1;
  }

  private releasePageCell(instance: TerrainShroudInstance): void {
    const key = instanceKey(instance);
    const direction = this.queuedReveals.get(key);
    this.queuedReveals.delete(key);
    this.releaseRenderedCell(instance);
    // This removal and the incoming terrain are committed atomically; begin the sweep only now.
    if (direction) this.reveal.start(instance.col, instance.row, direction);
  }

  private releaseRenderedCell(instance: TerrainShroudInstance): void {
    const key = instanceKey(instance);
    const rendered = this.renderedInstances.get(key);
    if (!rendered) return;
    this.renderedInstances.delete(key);
    if (rendered.coversLand) this.reveal.releaseHeld(rendered.col, rendered.row);
    if (rendered.frontier) this.frontierInstances -= 1;
  }

  private markDirty(instances: readonly TerrainShroudInstance[]): void {
    const region = resolveTerrainFogInfluence(instances);
    if (region) this.dirtyRegions.push(region);
  }

  private rebuildMask(layout: TerrainFogMaskLayout, preparedMask: TerrainFogMask | null): void {
    const prepared = preparedMask && isSameTerrainFogMaskLayout(preparedMask, layout) ? preparedMask : null;
    this.mask = prepared ?? buildTerrainFogMask(Array.from(this.renderedInstances.values()));
    this.dirtyRegions.length = 0;
    this.metrics.fullRebuilds += 1;
    this.positionFogMesh(layout.bounds);
  }

  private writeDirtyRegions(mask: TerrainFogMask): void {
    for (const region of this.dirtyRegions) {
      this.metrics.texelsWritten += writeTerrainFogMaskRegion(mask, this.renderedInstances.values(), region);
      this.metrics.pageWrites += 1;
    }
    this.dirtyRegions.length = 0;
  }

  private positionFogMesh({ maxX, maxZ, minX, minZ }: TerrainFogMaskBounds): void {
    this.materials.bounds.value.set(minX, minZ, maxX - minX, maxZ - minZ);
    if (this.streaming) return;
    this.fogMesh.position.set((minX + maxX) / 2, FOG_PLANE_HEIGHT, (minZ + maxZ) / 2);
    this.fogMesh.scale.set(maxX - minX, 1, maxZ - minZ);
    this.fogMesh.visible = true;
  }

  private uploadFogMask(): void {
    if (!this.mask) return;
    this.resizeFogMaskTexture(this.mask.width, this.mask.height);
    this.textureData.set(this.mask.data);
    this.maskTexture.needsUpdate = true;
    this.publishWorldFog();
  }

  private publishWorldFog(): void {
    if (!this.streaming) return;
    WORLD_FOG.show(this.maskTexture, this.materials.bounds.value);
    WORLD_FOG.follow(this.reveal);
  }

  private resizeFogMaskTexture(width: number, height: number): void {
    if (this.maskTextureWidth === width && this.maskTextureHeight === height) return;
    const previousTexture = this.maskTexture;
    this.textureData = new Uint8Array(width * height);
    this.maskTexture = createFogMaskTexture(this.textureData, width, height);
    this.maskTextureWidth = width;
    this.maskTextureHeight = height;
    this.materials.maskTexture.value = this.maskTexture;
    previousTexture.dispose();
  }
}

function createFogMaskTexture(data: Uint8Array, width: number, height: number): DataTexture {
  const mask = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  mask.name = "terrain-exploration-fog-mask";
  mask.minFilter = LinearFilter;
  mask.magFilter = LinearFilter;
  mask.wrapS = ClampToEdgeWrapping;
  mask.wrapT = ClampToEdgeWrapping;
  mask.flipY = true;
  mask.generateMipmaps = false;
  mask.needsUpdate = true;
  return mask;
}

function createFogBounds() {
  return uniform(new Vector4(0, 0, 1, 1));
}

function sinkingShore(lit: Node<"vec4">, cover: Node<"float">) {
  return Fn(() => {
    const ground = lit.toVar();
    If(cover.greaterThan(0.01), () => {
      const exposed = float(1).toVar();
      If(MAP_RINGS.on.greaterThan(0), () => {
        exposed.assign(stepsToTheDark(positionWorld.xz).greaterThan(0).select(0, 1));
      });
      If(exposed.greaterThan(0), () => {
        const { curl, colour } = mistBankAt(positionWorld.xz, cover, float(0));
        const tide = smoothstep(0.12, 0.96, cover.add(curl.sub(0.5).mul(0.85)));
        ground.assign(mix(ground, vec4(colour, ground.a), tide));
      });
    });
    return ground;
  })();
}

function createFogMaterial(
  focus: UniformNode<"vec4", Vector4>,
  reveal: TerrainFogReveal,
  maskTexture: DataTexture,
  deepFloor: DeepFloorUniforms,
  blitzEdge: BlitzEdgeUniforms,
): FogMaterialSet {
  const bounds = createFogBounds();
  const streaming = uniform(0, "float");
  const clarity = uniform(1, "float");
  const motionStrength = uniform(1, "float");
  const ethereal = uniform(0, "float");
  const beyond = uniform(0, "float");
  const mistStrength = uniform(1, "float");
  const material = new MeshBasicNodeMaterial();
  material.name = "terrain-exploration-mist";
  material.transparent = false;
  material.depthTest = false;
  material.depthWrite = false;
  material.alphaTest = 0.001;
  material.toneMapped = true;
  material.fog = false;

  const drift = time.mul(motionStrength);
  // Anchor drifting color to the backdrop rather than screen coordinates.
  const fogGround = positionWorld;
  const broadMist = mx_noise_float(
    vec3(fogGround.x.mul(0.16).add(drift.mul(0.06)), fogGround.z.mul(0.16).sub(drift.mul(0.04)), drift.mul(0.025)),
  );
  const wisps = mx_noise_float(
    vec3(
      fogGround.x.mul(0.7).add(broadMist.mul(0.7)).sub(drift.mul(0.12)),
      fogGround.z.mul(0.7).add(drift.mul(0.08)),
      drift.mul(0.06),
    ),
  );
  const mistNoise = broadMist.mul(0.55).add(wisps.mul(0.45)).add(0.5).clamp(0, 1);
  const worldUv = positionWorld.xz.sub(bounds.xy).div(bounds.zw);
  const inside = worldUv.x
    .greaterThanEqual(0)
    .and(worldUv.x.lessThanEqual(1))
    .and(worldUv.y.greaterThanEqual(0))
    .and(worldUv.y.lessThanEqual(1));
  const maskTextureNode = texture(maskTexture, vec2(worldUv.x, float(1).sub(worldUv.y)));
  const exploration = inside.select(maskTextureNode.r, float(0));
  const mask = exploration;
  // Compress the veil toward unexplored ground so known coastlines and units stay legible.
  // Both treatments share the same authoritative mask and fully covered interior.
  const edgeBand = smoothstep(0.12, 0.48, mask).mul(float(1).sub(smoothstep(0.68, 1, mask)));
  // The unexplored world recedes into charcoal; moving wisps gather where solid ground ends.
  // Keep a little movement in the interior without turning it into a bright cloud-covered surface.
  const cloudVeil = smoothstep(0.18, 0.86, mistNoise).mul(mistStrength);
  const mistLight = cloudVeil.mul(edgeBand.mul(0.24).add(0.12));
  // Motion changes the mist's color, never the exploration boundary or coverage.
  const coverage = smoothstep(mix(0.04, 0.28, clarity), mix(0.96, 0.8, clarity), mask);
  const frontierOpacity = coverage.clamp(0, TERRAIN_DEEP_FOG_OPACITY);
  const deepFog = smoothstep(0.9, 0.985, mask);
  const surfaceOpacity = mix(frontierOpacity, float(TERRAIN_DEEP_FOG_OPACITY), deepFog);
  // Obscured basalt is a public-coordinate pattern, never a blur of hidden world geometry.
  const slabDistance = terrainHexEdgeDistance(fogGround.xz.div(BASALT_BLOCK_RADIUS)).mul(BASALT_BLOCK_RADIUS);
  const slab = smoothstep(0.025, 0.12, slabDistance).mul(0.003).mul(mistNoise.mul(0.6).add(0.4));
  const basaltFog = color("#111318").add(slab).add(mistLight.mul(0.065));
  const mapEnd = Fn(() => {
    const end = vec2(0).toVar();
    If(beyond.greaterThan(0), () => {
      end.x.assign(deepBeyondEdge(positionWorld.xz, deepFloor));
    }).ElseIf(blitzEdge.hexagon.z.greaterThan(0), () => {
      const past = beyondBlitzEdge(positionWorld.xz, blitzEdge);
      end.assign(vec2(past, past));
    });
    return end;
  })();
  const beyondTheMap = mapEnd.x;
  material.colorNode = Fn(() => {
    const flame = reveal.burn(positionWorld.xz).toVar();
    const covered = mask.max(beyondTheMap).max(flame.y).toVar();
    const tileLine = mistTileLine().toVar();
    const shade = vec3(0).toVar();
    const bank = mistBankAt(positionWorld.xz, covered, tileLine);
    If(ethereal.greaterThan(0.5), () => {
      shade.assign(shadeFogHexBoundary(basaltFog, fogGround.xz));
    }).Else(() => {
      shade.assign(bank.colour);
      const rim = flame.x;
      const reach = positionWorld.xz.distance(focus.zw);
      const nearby = smoothstep(MAP_MARKS.grid.focusOuter, MAP_MARKS.grid.focusInner, reach);
      shade.addAssign(vec3(0.32, 0.2, 0.45).mul(tileLine).mul(nearby).mul(covered));
      shade.addAssign(
        vec3(0.62, 0.38, 1)
          .mul(rim.mul(0.85))
          .add(vec3(1, 0.82, 0.5).mul(rim.pow(5).mul(0.35))),
      );
    });
    return mistOfTheDark(shade.mul(mapEnd.y.mul(BLITZ_EDGE_DARKEN).oneMinus()), bank.curl, covered, tileLine, mask);
  })();
  material.opacityNode = mix(surfaceOpacity.max(beyondTheMap), float(1), streaming);
  return {
    bounds,
    streaming,
    clarity,
    material,
    maskTexture: maskTextureNode,
    mistStrength,
    motionStrength,
    ethereal,
    beyond,
  };
}

function shadeFogHexBoundary(surfaceColor: Node<"vec3">, ground: Node<"vec2">): Node<"vec3"> {
  const edgeDistance = terrainHexEdgeDistance(ground);
  const pixelWidth = fwidth(edgeDistance).max(0.001);
  const border = smoothstep(0.008, pixelWidth.mul(1.2).add(0.008), edgeDistance).oneMinus();
  return mix(surfaceColor, color("#747970"), border.mul(0.2));
}

export const lantern = uniform(new Vector3(0, 0, -100));

export const darkShadow = uniform(new Vector4(0, 0, 0, 0));

function lanternLight() {
  const away = positionWorld.xz.sub(lantern.xy);
  return smoothstep(3, 0, away.length())
    .mul(smoothstep(26, 18, time.sub(lantern.z)))
    .mul(0.24);
}

function mistOfTheDark(
  base: Node<"vec3">,
  curl: Node<"float">,
  covered: Node<"float">,
  tileLine: Node<"float">,
  mask: Node<"float">,
) {
  const shown = base.toVar();
  If(MAP_RINGS.on.greaterThan(0), () => {
    const steps = stepsToTheDark(positionWorld.xz);
    If(steps.greaterThan(0), () => {
      const { shade, cloud } = shadowInMist(positionWorld.xz.sub(MAP_RINGS.centre), steps, shown, curl);
      const ground = vec3(0.002).add(shade.mul(0.28));
      shown.assign(mix(ground, shade, covered).add(tileLine.mul(0.001)));
      if (settledGraphics()?.profile.paintedNoise) shown.addAssign(vec3(0.04, 0.044, 0.048).mul(lanternLight()));
      If(darkShadow.w.notEqual(0).and(mask.greaterThan(0.99)), () => {
        If(WORLD_FOG.revealedHexAt(positionWorld.xz).lessThan(0.01), () => {
          const p = positionWorld.xz.sub(darkShadow.xy);
          const shadow = vec4(0).toVar();
          If(darkShadow.w.greaterThan(0), () => {
            shadow.assign(passingBack(p, darkShadow.z, cloud));
          }).Else(() => {
            shadow.assign(reachingLimb(p, darkShadow.z, cloud));
          });
          shown.assign(mix(shown, shadow.rgb, shadow.a));
        });
      });
    });
  });
  return shown;
}

function mistBank(height: number) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const sheet = createFogMesh(material);
  sheet.visible = true;
  sheet.name = "Dark mist";
  sheet.renderOrder = height < 1 ? 5 : 6;
  sheet.onBeforeRender = (_renderer, _scene, camera) => {
    sheet.position.set(camera.position.x, height, camera.position.z);
    sheet.scale.setScalar(140);
    sheet.updateMatrixWorld();
  };
  const veil = Fn(() => {
    const layer = vec4(0).toVar();
    If(MAP_RINGS.on.greaterThan(0), () => {
      const steps = stepsToTheDark(positionWorld.xz);
      If(steps.greaterThan(-1.3), () => {
        const high = positionWorld.y.greaterThan(1);
        const at = positionWorld.xz.sub(MAP_RINGS.centre);
        const wind = high.select(vec2(0.18, -0.15), vec2(-0.15, 0.07));
        const cloud = rollingMist(at.mul(high.select(0.78, 1.3)).add(wind.mul(time))).toVar();
        const wall = smoothstep(-1.25, 0.65, steps);
        const light = lanternLight();
        const mist = cloud.mul(cloud).toVar();
        const grey = mist.mul(0.06).add(0.005);
        layer.rgb.assign(vec3(grey).add(vec3(0.12, 0.13, 0.14).mul(light)));
        layer.a.assign(mist.mul(high.select(0.28, 0.46)).add(light.mul(0.16)));
        If(high.not(), () => {
          const halo = visibleSiteGlow(positionWorld.xz.add(vec2(0, 0.28)));
          layer.rgb.addAssign(vec3(0.06).mul(halo));
          layer.a.addAssign(halo.mul(0.26));
        });
        const ray = positionWorld.sub(cameraPosition);
        const ground = positionWorld.xz.add(ray.xz.mul(positionWorld.y.div(ray.y.negate().max(0.1)))).toVar();
        const open = WORLD_FOG.revealedHexAt(ground).mul(smoothstep(0, 0.12, terrainHexEdgeDistance(ground)));
        layer.a.mulAssign(wall.mul(open.oneMinus()));
      });
    });
    return layer;
  })().toVar();
  material.colorNode = veil.rgb;
  material.opacityNode = veil.a;
  return sheet;
}

function visibleSiteGlow(at: Node<"vec2">) {
  const center = nearestHexLocalPosition(at);
  return WORLD_FOG.revealedHexAt(at).mul(smoothstep(0.86, 0, center.length()));
}

function passingBack(p: Node<"vec2">, t: Node<"float">, cloud: Node<"float">) {
  const x = p.x.sub(t.mul(1.15)).add(0.8);
  const y = p.y.add(2.7).sub(x.mul(0.24).sin().mul(0.7)).add(cloud.sub(0.5).mul(0.24));
  const fins = x
    .mul(3.4)
    .sub(y.mul(1.8))
    .sin()
    .max(0)
    .pow(4)
    .mul(0.46)
    .mul(smoothstep(0, -0.6, y));
  const body = vec2(x.mul(0.23), y.mul(0.95))
    .length()
    .sub(1)
    .sub(fins.mul(smoothstep(4, 2, x.abs())));
  return edgedShadow(body, smoothstep(darkShadow.w, 1.45, t.abs()), cloud);
}

function reachingLimb(p: Node<"vec2">, t: Node<"float">, cloud: Node<"float">) {
  const reach = smoothstep(darkShadow.w.abs(), 0.5, t.abs());
  const along = p.x.mul(-0.72).sub(p.y.mul(0.7));
  const curve = p.x
    .mul(0.7)
    .sub(p.y.mul(0.72))
    .add(along.mul(2).add(t.mul(0.8)).sin().mul(0.28));
  const limb = curve
    .abs()
    .sub(along.mul(0.04).add(0.025))
    .max(float(4.8).sub(reach.mul(3.85)).sub(along));
  return edgedShadow(limb.mul(2.8), smoothstep(5.5, 3.8, along).mul(smoothstep(0, 0.38, reach)), cloud);
}

function edgedShadow(distance: Node<"float">, weight: Node<"float">, cloud: Node<"float">) {
  const fringe = smoothstep(0.95, 0.08, distance);
  const core = smoothstep(0.23, -0.12, distance);
  const ray = cloud.mul(0.052).add(0.015);
  return vec4(vec3(ray.mul(core.oneMinus()).add(0.0007)), fringe.mul(weight));
}

function createFogMesh(material: MeshBasicNodeMaterial): Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  const geometry = new PlaneGeometry(1, 1, 1, 1);
  geometry.name = "terrain-exploration-fog-sheet-geometry";
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, material);
  mesh.name = FOG_MESH_NAME;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  // Draw first without writing depth, so even sea beds and water below the fog height replace it.
  mesh.renderOrder = -1_000;
  mesh.raycast = disableFogRaycast;
  mesh.visible = false;
  return mesh;
}

/** The cells whose mask contribution differs between a page's previous and next shroud, old and new alike. */
function resolveChangedFogCells(
  previous: readonly TerrainShroudInstance[],
  nextByKey: ReadonlyMap<string, TerrainShroudInstance>,
): TerrainShroudInstance[] {
  const changed: TerrainShroudInstance[] = [];
  const unchangedKeys = new Set<string>();
  for (const instance of previous) {
    const key = instanceKey(instance);
    const next = nextByKey.get(key);
    if (next && isSameFogCell(instance, next)) unchangedKeys.add(key);
    else changed.push(instance);
  }
  nextByKey.forEach((instance, key) => {
    if (!unchangedKeys.has(key)) changed.push(instance);
  });
  return changed;
}

function isSameFogCell(left: TerrainShroudInstance, right: TerrainShroudInstance): boolean {
  return (
    left.frontier === right.frontier &&
    left.frontierDirection[0] === right.frontierDirection[0] &&
    left.frontierDirection[1] === right.frontierDirection[1] &&
    left.worldX === right.worldX &&
    left.worldZ === right.worldZ
  );
}

function retainFogCell(
  incoming: Map<string, TerrainShroudInstance>,
  rendered: ReadonlyMap<string, TerrainShroudInstance>,
  key: string,
): void {
  if (incoming.has(key)) return;
  const retained = rendered.get(key);
  if (retained) incoming.set(key, retained);
}

function requireFogCapacity(count: number): void {
  if (count > TERRAIN_FOG_CELL_CAPACITY) {
    throw new Error(`Terrain exploration fog exceeded ${TERRAIN_FOG_CELL_CAPACITY} cells`);
  }
}

function instanceKey(instance: Pick<TerrainShroudInstance, "col" | "row">): string {
  return terrainCellKey(instance.col, instance.row);
}

function disableFogRaycast(raycaster: unknown, intersects: unknown[]): void {
  void raycaster;
  void intersects;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}
