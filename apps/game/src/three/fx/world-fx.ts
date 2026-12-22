import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";

// The HUD sheet's face (tokens.ts, the reading face), as the map's labels read it: an effect's words are the HUD's.
const HUD_LABEL_FACE = "var(--hud-font)";

const WORLD_FX_RENDER_ORDER = 10_000;

interface TextFxSpec {
  color: string;
  text: string;
  x: number;
  y: number;
  z: number;
}

const DURATION_SECONDS = 1.5;
const FADE_OUT_SECONDS = 0.5;
const FLOAT_HEIGHT = 2;
const FLOAT_RIGHT = 1.2;

class TextFxEffect {
  private readonly group = new THREE.Group();
  private readonly label: CSS2DObject;
  private age = 0;

  constructor(
    parent: THREE.Object3D,
    private readonly spec: TextFxSpec,
  ) {
    this.group.renderOrder = WORLD_FX_RENDER_ORDER;
    this.group.position.set(spec.x, spec.y, spec.z);

    const div = document.createElement("div");
    div.className = "troop-diff-fx";
    div.textContent = spec.text;
    div.style.color = spec.color;
    div.style.fontFamily = HUD_LABEL_FACE;
    div.style.fontSize = "36px";
    div.style.fontWeight = "bold";
    div.style.textShadow = "0 0 12px black, 0 0 6px black, 2px 2px 4px black";
    div.style.opacity = "0";
    div.style.transition = "none";

    this.label = new CSS2DObject(div);
    this.group.add(this.label);
    parent.add(this.group);
  }

  public update(deltaTime: number): boolean {
    this.age += deltaTime;
    const fade = Math.max(this.age - DURATION_SECONDS, 0) / FADE_OUT_SECONDS;
    if (fade >= 1) return false;

    const progress = Math.min(this.age / DURATION_SECONDS, 1);
    this.label.element.style.opacity = `${fade > 0 ? 1 - fade : Math.min(this.age / 0.15, 1)}`;
    this.group.position.x = this.spec.x + FLOAT_RIGHT * progress + fade * 0.3;
    this.group.position.y = this.spec.y + FLOAT_HEIGHT * progress + fade * 0.5;
    return true;
  }

  public destroy(): void {
    this.label.element.remove();
    this.group.removeFromParent();
  }
}

export class WorldFx {
  private readonly endings = new Map<TextFxEffect, () => void>();
  private readonly root = new THREE.Group();

  constructor(scene: THREE.Scene) {
    this.root.name = "world-fx";
    scene.add(this.root);
  }

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public hasActiveEffects(): boolean {
    return this.endings.size > 0;
  }

  public update(deltaTime: number): void {
    for (const effect of this.endings.keys()) if (!effect.update(deltaTime)) this.end(effect);
  }

  public destroy(): void {
    for (const effect of this.endings.keys()) this.end(effect);
    this.root.removeFromParent();
  }

  public spawnTextFx(spec: TextFxSpec): Promise<void> {
    return new Promise((resolve) => this.endings.set(new TextFxEffect(this.root, spec), resolve));
  }

  private end(effect: TextFxEffect): void {
    effect.destroy();
    this.endings.get(effect)?.();
    this.endings.delete(effect);
  }
}
