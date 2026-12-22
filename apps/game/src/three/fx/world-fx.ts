import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { HUD_COLORS } from "@/tokens";
import type { PipelineCompiler } from "../pipeline-compiler";

// The HUD sheet's face (tokens.ts, the reading face), as the map's labels read it: an effect's words are the HUD's.
const HUD_LABEL_FACE = "var(--hud-font)";

const WORLD_FX_RENDER_ORDER = 10_000;

interface IconFxAnimationRuntime {
  readonly baseSize: number;
  readonly initialX: number;
  readonly initialY: number;
  readonly initialZ: number;
  offsetPosition(dx: number, dy: number, dz: number): void;
  setOpacity(opacity: number): void;
  setPosition(x: number, y: number, z: number): void;
  setRotation(rotation: number): void;
  setScale(x: number, y: number, z: number): void;
}

export interface IconFxSpec {
  animate: (fx: IconFxAnimationRuntime, elapsed: number) => boolean;
  labelText?: string;
  size: number;
  texture: THREE.Texture;
  type: string;
  x: number;
  y: number;
  z: number;
}

export interface TextFxSpec {
  color: string;
  duration?: number;
  fadeOutDuration?: number;
  floatHeight?: number;
  floatRight?: number;
  fontSize?: string;
  text: string;
  x: number;
  y: number;
  z: number;
}

export interface WorldFxHandle {
  dispose(): void;
  end(): void;
  promise: Promise<void>;
}

interface ManagedWorldFxEffect {
  isDestroyed: boolean;
  onComplete(resolve: () => void): void;
  startEnding(): void;
  destroy(): void;
  update(deltaTime: number): boolean;
}

class IconWorldFxEffect implements ManagedWorldFxEffect, IconFxAnimationRuntime {
  public readonly group: THREE.Group;
  public readonly initialX: number;
  public readonly initialY: number;
  public readonly initialZ: number;
  public readonly baseSize: number;
  public isDestroyed = false;

  private readonly material: THREE.MeshBasicMaterial;
  private readonly pivot = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly baseScale = new THREE.Vector3();
  private readonly animateCallback: IconFxSpec["animate"];
  private readonly label?: CSS2DObject;
  private age = 0;
  private resolvePromise?: () => void;
  private endStartTime = 0;
  private readonly endDuration = 0.5;
  private isEnding = false;

  constructor(
    parent: THREE.Object3D,
    private readonly spec: IconFxSpec,
  ) {
    this.group = new THREE.Group();
    this.group.renderOrder = WORLD_FX_RENDER_ORDER;
    this.group.position.set(spec.x, spec.y, spec.z);
    this.initialX = spec.x;
    this.initialY = spec.y;
    this.initialZ = spec.z;
    this.baseSize = spec.size;
    this.animateCallback = spec.animate;

    if (spec.labelText) {
      const div = document.createElement("div");
      div.className = "fx-label";
      div.textContent = spec.labelText;
      div.style.color = HUD_COLORS.gold;
      div.style.fontFamily = HUD_LABEL_FACE;
      div.style.fontSize = "16px";
      div.style.fontWeight = "bold";
      div.style.textShadow = "0 0 5px black";

      this.label = new CSS2DObject(div);
      this.label.position.set(0, 1.15, 0);
      this.group.add(this.label);
    }

    this.material = createIconMaterial(spec.texture);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.renderOrder = WORLD_FX_RENDER_ORDER;
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      this.pivot.quaternion.copy(camera.quaternion);
      this.applyScale();
    };
    this.setScale(spec.size, spec.size, spec.size);
    this.pivot.add(this.mesh);
    this.group.add(this.pivot);

    parent.add(this.group);
  }

  public onComplete(resolve: () => void): void {
    this.resolvePromise = resolve;
  }

  public startEnding(): void {
    if (!this.isEnding) {
      this.isEnding = true;
      this.endStartTime = this.age;
    }
  }

  public update(deltaTime: number): boolean {
    if (this.isDestroyed) {
      return false;
    }

    this.age += deltaTime;
    const elapsed = this.age;

    if (this.isEnding) {
      const endElapsed = elapsed - this.endStartTime;
      if (endElapsed < this.endDuration) {
        const fadeProgress = endElapsed / this.endDuration;
        this.setOpacity(1 - fadeProgress);
        this.setPosition(this.initialX, this.initialY + fadeProgress * 0.5, this.initialZ);
        return true;
      }

      this.resolvePromise?.();
      this.destroy();
      return false;
    }

    const alive = this.animateCallback(this, elapsed);
    if (!alive) {
      this.resolvePromise?.();
      this.destroy();
      return false;
    }

    return true;
  }

  public destroy(): void {
    if (this.isDestroyed) {
      return;
    }

    this.isDestroyed = true;

    if (this.label?.element) {
      this.label.element.remove();
    }

    if (this.label) {
      this.group.remove(this.label);
    }

    if (this.group.parent) {
      this.group.parent.remove(this.group);
    }

    this.disposeVisuals();
  }

  public offsetPosition(dx: number, dy: number, dz: number): void {
    this.group.position.x += dx;
    this.group.position.y += dy;
    this.group.position.z += dz;
  }

  public setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  public setOpacity(opacity: number): void {
    this.material.opacity = opacity;
  }

  public setRotation(rotation: number): void {
    this.mesh.rotation.z = rotation;
  }

  public setScale(x: number, y: number, z: number): void {
    this.baseScale.set(x, y, z);
    this.applyScale();
  }

  private disposeVisuals(): void {
    this.material.dispose();
    this.mesh.geometry.dispose();
    this.pivot.clear();
  }

  private applyScale(): void {
    const aspectRatio = resolveTextureAspectRatio(this.spec.texture);
    this.mesh.scale.set(this.baseScale.x * aspectRatio, this.baseScale.y, this.baseScale.z);
  }
}

function createIconMaterial(texture: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    map: texture,
    opacity: 0,
    side: THREE.DoubleSide,
    transparent: true,
  });
}

class TextWorldFxEffect implements ManagedWorldFxEffect {
  public readonly group: THREE.Group;
  public readonly label: CSS2DObject;
  public isDestroyed = false;
  private age = 0;
  private readonly initialX: number;
  private readonly initialY: number;
  private readonly floatHeight: number;
  private readonly floatRight: number;
  private readonly duration: number;
  private readonly fadeOutDuration: number;
  private resolvePromise?: () => void;
  private isEnding = false;
  private endStartTime = 0;

  constructor(parent: THREE.Object3D, spec: TextFxSpec) {
    this.group = new THREE.Group();
    this.group.renderOrder = WORLD_FX_RENDER_ORDER;
    this.group.position.set(spec.x, spec.y, spec.z);
    this.initialX = spec.x;
    this.initialY = spec.y;
    this.floatHeight = spec.floatHeight ?? 2.0;
    this.floatRight = spec.floatRight ?? this.floatHeight * 0.6;
    this.duration = spec.duration ?? 1.5;
    this.fadeOutDuration = spec.fadeOutDuration ?? 0.5;

    const div = document.createElement("div");
    div.className = "troop-diff-fx";
    div.textContent = spec.text;
    div.style.color = spec.color;
    div.style.fontFamily = HUD_LABEL_FACE;
    div.style.fontSize = spec.fontSize ?? "36px";
    div.style.fontWeight = "bold";
    div.style.textShadow = "0 0 12px black, 0 0 6px black, 2px 2px 4px black";
    div.style.opacity = "0";
    div.style.transition = "none";

    this.label = new CSS2DObject(div);
    this.group.add(this.label);
    parent.add(this.group);
  }

  public onComplete(resolve: () => void): void {
    this.resolvePromise = resolve;
  }

  public startEnding(): void {
    if (!this.isEnding) {
      this.isEnding = true;
      this.endStartTime = this.age;
    }
  }

  public update(deltaTime: number): boolean {
    if (this.isDestroyed) {
      return false;
    }

    this.age += deltaTime;

    if (!this.isEnding && this.age > this.duration) {
      this.startEnding();
    }

    if (this.isEnding) {
      const endElapsed = this.age - this.endStartTime;
      if (endElapsed < this.fadeOutDuration) {
        const fadeProgress = endElapsed / this.fadeOutDuration;
        this.label.element.style.opacity = `${1 - fadeProgress}`;
        const extraMove = fadeProgress * 0.5;
        this.group.position.x = this.initialX + this.floatRight + extraMove * 0.6;
        this.group.position.y = this.initialY + this.floatHeight + extraMove;
        return true;
      }

      this.resolvePromise?.();
      this.destroy();
      return false;
    }

    if (this.age < 0.15) {
      this.label.element.style.opacity = `${this.age / 0.15}`;
    } else {
      this.label.element.style.opacity = "1";
    }

    const progress = Math.min(this.age / this.duration, 1);
    this.group.position.x = this.initialX + this.floatRight * progress;
    this.group.position.y = this.initialY + this.floatHeight * progress;

    return true;
  }

  public destroy(): void {
    if (this.isDestroyed) {
      return;
    }

    this.isDestroyed = true;
    this.label.element.remove();
    this.group.remove(this.label);

    if (this.group.parent) {
      this.group.parent.remove(this.group);
    }
  }
}

export class WorldFx {
  private readonly activeEffects = new Set<ManagedWorldFxEffect>();
  private readonly root = new THREE.Group();

  constructor(private readonly scene: THREE.Scene) {
    this.root.name = "world-fx";
    scene.add(this.root);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public update(deltaTime: number): void {
    if (this.activeEffects.size === 0) {
      return;
    }

    this.activeEffects.forEach((effect) => {
      effect.update(deltaTime);
    });
  }

  public destroy(): void {
    [...this.activeEffects].forEach((effect) => {
      effect.destroy();
    });
    this.activeEffects.clear();
    this.root.parent?.remove(this.root);
  }

  public spawnTextFx(spec: TextFxSpec): WorldFxHandle {
    return this.registerEffect(new TextWorldFxEffect(this.root, spec));
  }

  public spawnIconFx(spec: IconFxSpec): WorldFxHandle {
    return this.registerEffect(new IconWorldFxEffect(this.root, spec));
  }

  public async warmIconTexture(texture: THREE.Texture, compilePipelines: PipelineCompiler): Promise<void> {
    const material = createIconMaterial(texture);
    const geometry = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = WORLD_FX_RENDER_ORDER;
    try {
      await compilePipelines(mesh, this.scene);
    } finally {
      material.dispose();
      geometry.dispose();
    }
  }

  private registerEffect(effect: ManagedWorldFxEffect): WorldFxHandle {
    this.activeEffects.add(effect);

    const cleanup = () => {
      this.activeEffects.delete(effect);
    };
    let resolvePromise: (() => void) | undefined;
    let settled = false;
    const finalize = () => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      resolvePromise?.();
    };

    const promise = new Promise<void>((resolve) => {
      resolvePromise = resolve;
      effect.onComplete(finalize);
    });

    const originalDestroy = effect.destroy.bind(effect);
    effect.destroy = () => {
      originalDestroy();
      finalize();
    };

    return {
      dispose: () => {
        effect.destroy();
      },
      end: () => {
        effect.startEnding();
      },
      promise,
    };
  }
}

function resolveTextureAspectRatio(texture: THREE.Texture): number {
  const image = texture.image as
    | { naturalWidth?: unknown; naturalHeight?: unknown; height?: unknown; width?: unknown }
    | undefined;

  // Prefer naturalWidth/naturalHeight (intrinsic dimensions) over width/height
  // (DOM layout dimensions) because off-DOM HTMLImageElements report width/height as 0.
  const rawW = typeof image?.naturalWidth === "number" && image.naturalWidth > 0 ? image.naturalWidth : undefined;
  const rawH = typeof image?.naturalHeight === "number" && image.naturalHeight > 0 ? image.naturalHeight : undefined;
  const width: number = rawW ?? (typeof image?.width === "number" ? image.width : NaN);
  const height: number = rawH ?? (typeof image?.height === "number" ? image.height : NaN);

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 1;
  }

  return width / height;
}
