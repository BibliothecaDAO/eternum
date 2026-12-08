import { HoverHexManager } from "@/three/managers/hover-hex-manager";
import { Particles } from "@/three/managers/particles";
import type { GroundLight, GroundLights } from "@/three/terrain/ground-lights";
import { FLAT_TERRAIN_SURFACE, type TerrainSurface } from "@/three/terrain/terrain-surface";
import * as THREE from "three";

const SELECTED_GLOW_KEY = "selected-hex";
const SELECTED_GLOW: GroundLight = { colour: new THREE.Color(0xffff80).multiplyScalar(0.3), reach: 3 };

/**
 * The selected hex holds the hover's filled look in the hover manager's own blue, the same ring the terrain lab
 * draws, so a held hex and the hex under the pointer never read as one thing; a particle ring lifts above it.
 */
export class SelectedHexManager {
  private readonly hover: HoverHexManager;
  private readonly particles: Particles;

  constructor(
    scene: THREE.Scene,
    private readonly terrainSurface: TerrainSurface = FLAT_TERRAIN_SURFACE,
    private readonly groundLights: GroundLights | null = null,
  ) {
    this.hover = new HoverHexManager(scene, terrainSurface);
    this.hover.setVisualMode("fill");
    this.particles = new Particles(scene);
    this.particles.setParticleSize(0.2);
  }

  setPosition(x: number, z: number) {
    this.hover.showHover(x, z);
    this.particles.setPosition(x, this.terrainSurface.sampleHeight(x, z) + 0.1, z);
    this.groundLights?.set(SELECTED_GLOW_KEY, x, z, SELECTED_GLOW);
  }

  resetPosition() {
    this.hover.hideHover();
    this.particles.resetPosition();
    this.groundLights?.remove(SELECTED_GLOW_KEY);
  }

  update(deltaTime: number) {
    this.hover.update(deltaTime);
    this.particles.update(deltaTime);
  }

  dispose() {
    this.groundLights?.remove(SELECTED_GLOW_KEY);
    this.hover.dispose();
    this.particles.dispose();
  }
}
