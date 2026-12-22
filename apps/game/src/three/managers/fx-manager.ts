import type * as THREE from "three";
import { WorldFx, type WorldFxHandle } from "../fx/world-fx";

export class FXManager {
  private readonly worldFx: WorldFx;
  private readonly activeLabelFx: Set<WorldFxHandle> = new Set();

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
    return this.activeLabelFx.size > 0;
  }

  public playTroopDiffFx(diff: number, x: number, y: number, z: number): Promise<void> {
    if (diff === 0) {
      return Promise.resolve();
    }

    const handle = this.worldFx.spawnTextFx({
      color: diff > 0 ? "rgb(94, 232, 94)" : "rgb(255, 80, 80)",
      text: diff > 0 ? `+${diff}` : `${diff}`,
      x,
      y,
      z,
    });

    this.activeLabelFx.add(handle);
    void handle.promise.finally(() => {
      this.activeLabelFx.delete(handle);
    });

    return handle.promise;
  }

  public destroy(): void {
    this.activeLabelFx.clear();
    this.worldFx.destroy();
  }
}
