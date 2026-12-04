import Stats from "three/addons/libs/stats.module.js";
import type { RendererSurfaceLike } from "./renderer-backend";
import {
  clearGameRendererDebugGlobals,
  registerGameRendererDebugGlobals,
  type RendererDebugWindow,
} from "./game-renderer-debug-globals";
import { StatsRecorder } from "./stats-recorder";

export interface RendererMonitoringRuntime {
  initialize(): void;
  updateStatsPanel(): void;
  startStatsRecording(): void;
  stopStatsRecording(): unknown[];
  captureStatsSample(): void;
  exportStatsRecording(): void;
  dispose(): void;
}

interface CreateRendererMonitoringRuntimeInput {
  debugWindow: RendererDebugWindow & object;
  getSceneName: () => string;
  isGraphicsDevEnabled: boolean;
  renderer: RendererSurfaceLike;
  rendererOwner: unknown;
}

export function createRendererMonitoringRuntime(
  input: CreateRendererMonitoringRuntimeInput,
): RendererMonitoringRuntime {
  return new GameRendererMonitoringRuntime(input);
}

class GameRendererMonitoringRuntime implements RendererMonitoringRuntime {
  private stats?: Stats;
  private statsPanelKeyHandler?: (event: KeyboardEvent) => void;
  private statsDomElement?: HTMLElement;
  private statsRecorder?: StatsRecorder;
  private isDisposed = false;
  private isInitialized = false;

  constructor(private readonly input: CreateRendererMonitoringRuntimeInput) {}

  public initialize(): void {
    if (this.isInitialized || this.isDisposed) {
      return;
    }

    // The FPS panel is lazy (Ctrl+Shift+F): its per-frame canvas updates cost
    // real style-recalc time in profiles, so an idle dev session pays nothing.
    this.registerStatsPanelToggle();
    this.initializeStatsRecorder();
    this.registerDebugGlobals();
    this.isInitialized = true;
  }

  public updateStatsPanel(): void {
    this.stats?.update();
  }

  public startStatsRecording(): void {
    this.statsRecorder?.start();
  }

  public stopStatsRecording(): unknown[] {
    return this.statsRecorder?.stop() ?? [];
  }

  public captureStatsSample(): void {
    this.statsRecorder?.capture();
  }

  public exportStatsRecording(): void {
    this.statsRecorder?.exportAsJSON();
  }

  public dispose(): void {
    if (this.isDisposed) {
      return;
    }

    this.isDisposed = true;

    clearGameRendererDebugGlobals(this.input.debugWindow);

    this.removeStatsPanel();
    if (this.statsPanelKeyHandler) {
      window.removeEventListener("keydown", this.statsPanelKeyHandler);
      this.statsPanelKeyHandler = undefined;
    }

    this.statsRecorder?.destroy();
    this.statsRecorder = undefined;
  }

  private registerStatsPanelToggle(): void {
    if (!this.input.isGraphicsDevEnabled || typeof window === "undefined") {
      return;
    }
    this.statsPanelKeyHandler = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key === "F") {
        event.preventDefault();
        this.toggleStatsPanel();
      }
    };
    window.addEventListener("keydown", this.statsPanelKeyHandler);
  }

  private toggleStatsPanel(): void {
    if (this.stats) {
      this.removeStatsPanel();
      return;
    }
    const stats = new (Stats as any)();
    this.stats = stats;
    document.body.appendChild(stats.dom);
    this.statsDomElement = stats.dom;
  }

  private removeStatsPanel(): void {
    if (this.statsDomElement?.parentNode) {
      this.statsDomElement.parentNode.removeChild(this.statsDomElement);
    }
    this.statsDomElement = undefined;
    this.stats = undefined;
  }

  private initializeStatsRecorder(): void {
    this.statsRecorder = new StatsRecorder({
      getRendererInfo: () => this.input.renderer.info,
      getSceneName: this.input.getSceneName,
      isGraphicsDevEnabled: this.input.isGraphicsDevEnabled,
    });
    this.statsRecorder.setupKeyboardShortcuts();
  }

  /** Dev mode reports the renderer on the window, its world included: the playtest's plate probe reads it there. */
  private registerDebugGlobals(): void {
    if (!this.input.isGraphicsDevEnabled) return;
    registerGameRendererDebugGlobals(this.input.debugWindow, this.input.rendererOwner);
  }
}
