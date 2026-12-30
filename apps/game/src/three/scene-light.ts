import { PointLight, type Scene } from "three";

import { settledGraphics } from "./render-profile";

export class SceneLight {
  public readonly light = new PointLight("#ffffff", 0, 6, 1.6);
  private holder: object | null = null;

  public claim(holder: object): boolean {
    this.holder ??= holder;
    return this.holder === holder;
  }

  public isHeldBy(holder: object): boolean {
    return this.holder === holder;
  }

  public release(holder: object): void {
    if (this.holder !== holder) return;
    this.holder = null;
    this.light.intensity = 0;
  }
}

const lights = new WeakMap<Scene, SceneLight>();

export function sceneLightOf(scene: Scene): SceneLight | null {
  if (!settledGraphics()?.device.look.sceneLight) return null;
  const standing = lights.get(scene);
  if (standing) return standing;
  const made = new SceneLight();
  lights.set(scene, made);
  scene.add(made.light);
  return made;
}
