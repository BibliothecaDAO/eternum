import type GUI from "lil-gui";

/**
 * Configuration for the performance simulation helper
 */
interface WorldmapPerfSimulationConfig {
  guiFolder: GUI;
  getLandShown: () => boolean;
  setLandShown: (value: boolean) => void;
  getRenderChunkSize: () => { width: number; height: number };
  requestChunkRefresh: (force: boolean) => void;
}

/**
 * Performance simulation helper for WorldmapScene.
 * Provides debug GUI controls for benchmarking and testing.
 */
export class WorldmapPerfSimulation {
  private config: WorldmapPerfSimulationConfig;

  constructor(config: WorldmapPerfSimulationConfig) {
    this.config = config;
  }

  /**
   * Setup GUI controls for performance simulation
   */
  setupPerformanceSimulationGUI(): void {
    const perfFolder = this.config.guiFolder.addFolder("Perf Simulation");

    // Create a state object for the GUI binding
    const simulationState = {
      landShown: this.config.getLandShown(),
    };

    perfFolder
      .add(simulationState, "landShown")
      .name("Show All Biomes")
      .onChange((value: boolean) => {
        console.log(`[Performance] Show all biomes: ${value}`);
        this.config.setLandShown(value);
        this.config.requestChunkRefresh(true);
      });

    // Render-size is fixed at runtime to keep scene/model/manager bounds in sync.
    const renderChunkSize = this.config.getRenderChunkSize();
    const renderSizeState = {
      renderSize: `${renderChunkSize.width}x${renderChunkSize.height}`,
    };
    perfFolder.add(renderSizeState, "renderSize").name("Render Size (Fixed)");

    perfFolder.close();
  }
}
