import type * as THREE from "three";
import { createWorldFxBackend, type WorldFxBackend, type WorldFxHandle } from "../fx/world-fx-backends";
import type { RendererFxCapabilities } from "../renderer-fx-capabilities";
import { snapshotRendererFxCapabilities } from "../renderer-fx-capabilities";

interface FXManagerOptions {
  backendFactory?: typeof createWorldFxBackend;
  capabilities?: RendererFxCapabilities;
}

export class FXManager {
  private readonly backend: WorldFxBackend;
  private readonly activeLabelFx: Set<WorldFxHandle> = new Set();

  constructor(scene: THREE.Scene, options: FXManagerOptions = {}) {
    this.backend = (options.backendFactory ?? createWorldFxBackend)({
      capabilities: options.capabilities ?? snapshotRendererFxCapabilities(),
      scene,
    });
  }

  public setVisible(visible: boolean): void {
    this.backend.setVisible(visible);
  }

  public update(deltaTime: number): void {
    this.backend.update(deltaTime);
  }

  public hasActiveLabelFx(): boolean {
    return this.activeLabelFx.size > 0;
  }

  public playTroopDiffFx(diff: number, x: number, y: number, z: number): Promise<void> {
    if (diff === 0) {
      return Promise.resolve();
    }

    const handle = this.backend.spawnTextFx({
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
    this.backend.destroy();
  }
}
