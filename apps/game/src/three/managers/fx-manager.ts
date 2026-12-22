import type * as THREE from "three";
import { WorldFx } from "../fx/world-fx";

export class FXManager {
  private readonly worldFx: WorldFx;

  constructor(scene: THREE.Scene) {
    this.worldFx = new WorldFx(scene);
  }

  public setVisible(visible: boolean): void {
    this.worldFx.setVisible(visible);
  }

  public update(deltaTime: number): void {
    this.worldFx.update(deltaTime);
  }

  public hasActiveLabelFx(): boolean {
    return this.worldFx.hasActiveEffects();
  }

  public playTroopDiffFx(diff: number, x: number, y: number, z: number): Promise<void> {
    if (diff === 0) {
      return Promise.resolve();
    }

    return this.worldFx.spawnTextFx({
      color: diff > 0 ? "rgb(94, 232, 94)" : "rgb(255, 80, 80)",
      text: diff > 0 ? `+${diff}` : `${diff}`,
      x,
      y,
      z,
    });
  }

  public destroy(): void {
    this.worldFx.destroy();
  }
}
