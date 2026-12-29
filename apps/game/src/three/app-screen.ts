import { mapCover } from "./map-veil";
import { HudStage } from "./game-ui/hud-stage";
import type { Texture } from "three";

import { env } from "../../env";

import { GameInterface } from "./game-ui/game-interface";
import { forwardLayers, gameLayers, launcherLayers } from "./game-ui/game-layers";
import { Travel } from "./launcher/travel";
import type { Lens } from "./map-finish";
import type { PipelineCompilingRenderer } from "./pipeline-compiler";
import { settledRenderProfile, settleGraphics } from "./render-profile";
import type { RendererBackend, RendererDeviceLostEvent, RendererSurfaceLike } from "./renderer-backend";
import { initializeRendererBackendRuntime } from "./renderer-backend-runtime";
import { rebootAfterDeviceLoss } from "./renderer-device-loss-recovery";
import { resolveRendererTargetPixelRatio } from "./renderer-display-runtime";
import { reportRendererDeviceLoss, reportRendererRecoveryFailure } from "./renderer-failure-reporting";
import { loadCloudPicture } from "./thick-cloud";
import { configureGltfTextureSupport } from "./utils/gltf-loader";

export type MatchDisplay = Pick<GameInterface, "applyRenderVisuals" | "resize" | "renderFrame" | "advance">;
type ScreenHolder = "place" | "match";

const SCREEN_HOLDER_MARK = "screenHolder";

export class AppScreen {
  readonly renderer: RendererSurfaceLike;
  readonly compiler: PipelineCompilingRenderer;
  readonly interface: GameInterface;
  readonly matchDisplay: MatchDisplay;
  readonly travel: Travel;
  private placeStands = false;
  private matchStands = false;
  private lost = false;
  private isMatchPictured = false;
  private pictureOfMatch: Texture | null = null;

  constructor(
    private readonly backend: RendererBackend & { renderer: RendererSurfaceLike },
    wantsLessMotion: () => boolean,
  ) {
    this.travel = new Travel(wantsLessMotion);
    this.renderer = backend.renderer;
    this.interface = new GameInterface({
      backend,
      size: { width: window.innerWidth, height: window.innerHeight },
      sceneRatio: resolveRendererTargetPixelRatio({
        devicePixelRatio: window.devicePixelRatio,
        cap: settledRenderProfile().visuals.pixelRatio,
      }),
    });
    this.compiler = this.interface.compiler;
    this.matchDisplay = this.displayForMatch();
    this.mount();
  }

  get isLost(): boolean {
    return this.lost;
  }

  standPlace(stands: boolean): void {
    this.placeStands = stands;
    this.showHolder();
  }

  standMatch(stands: boolean): void {
    this.matchStands = stands;
    this.showHolder();
  }

  get matchPicture(): Texture | null {
    return this.pictureOfMatch;
  }

  pictureMatch(isPictured: boolean): void {
    this.isMatchPictured = isPictured;
    this.pictureOfMatch = null;
  }

  setLens(lens: Lens | null): void {
    this.backend.setLens?.(lens);
  }

  recoverFrom(event: RendererDeviceLostEvent): void {
    reportRendererDeviceLoss(event, { recoveryAttempted: !this.lost });
    if (this.lost) return;
    this.lost = true;
    try {
      rebootAfterDeviceLoss(event.activeMode, window);
    } catch (error) {
      reportRendererRecoveryFailure(error, event.activeMode);
    }
  }

  private openMatch(): void {
    if (this.travel.isCovered || this.travel.goesIn) this.travel.arrive();
    else this.travel.cut();
    this.interface.showTravel(this.travel.withCover(mapCover()));
  }

  private advanceMatch(seconds: number): void {
    gameLayers.advance(seconds);
    const frame = gameLayers.hudFrame;
    if (frame) {
      gameLayers.hudFrame = null;
      const stage = (gameLayers.hud ??= new HudStage());
      void stage
        .prepare(frame.view, frame.width, frame.height)
        .catch((error) => console.error("HUD figure preparation failed", error));
    }
    gameLayers.hud?.advance(seconds);
    if (this.holder !== "match") return;
    this.travel.advanceOver(seconds);
    this.interface.showTravel(this.travel.withCover(mapCover()));
  }

  private get holder(): ScreenHolder | null {
    if (this.placeStands) return "place";
    return this.matchStands ? "match" : null;
  }

  private showHolder(): void {
    const { holder } = this;
    const before = document.documentElement.dataset[SCREEN_HOLDER_MARK];
    if (holder) document.documentElement.dataset[SCREEN_HOLDER_MARK] = holder;
    else delete document.documentElement.dataset[SCREEN_HOLDER_MARK];
    this.renderer.domElement.style.display = holder ? "" : "none";
    const layers = holder === "place" ? launcherLayers : gameLayers;
    this.interface.bringForward(layers);
    forwardLayers.bring(layers);
    gameLayers.setShown(holder === "match");
    launcherLayers.setShown(holder === "place");
    if (holder !== "match") return;
    this.pictureMatch(false);
    this.backend.dropLens?.();
    if (before !== "match") this.openMatch();
  }

  private displayForMatch(): MatchDisplay {
    return {
      applyRenderVisuals: (visuals) => this.interface.applyRenderVisuals(visuals),
      resize: (width, height) => this.interface.resize(width, height),
      advance: (seconds) => this.advanceMatch(seconds),
      renderFrame: (pipeline) => {
        if (gameLayers.hud) (pipeline.overlayPasses ??= []).push(gameLayers.hud);
        if (this.holder === "match") this.interface.renderFrame(pipeline);
        else if (this.isMatchPictured) this.pictureOfMatch = this.interface.renderBehind(pipeline);
        else this.interface.prepareFrame(pipeline);
      },
    };
  }

  private mount(): void {
    const canvas = this.renderer.domElement;
    canvas.id = "main-canvas";
    canvas.dataset.screenShake = "";
    document.body.append(canvas);
    gameLayers.standIn(document.body);
    launcherLayers.standIn(document.body);
    window.addEventListener("resize", () => this.interface.resize(window.innerWidth, window.innerHeight));
    this.showHolder();
  }
}

let opened: Promise<AppScreen> | null = null;

export function openAppScreen(isMobileDevice: boolean, wantsLessMotion: () => boolean): Promise<AppScreen> {
  opened ??= startAppScreen(isMobileDevice, wantsLessMotion).catch((error: unknown) => {
    opened = null;
    throw error;
  });
  return opened;
}

async function startAppScreen(isMobileDevice: boolean, wantsLessMotion: () => boolean): Promise<AppScreen> {
  await loadCloudPicture();
  let screen: AppScreen | null = null;
  const { backend, renderer } = await initializeRendererBackendRuntime({
    envBuildMode: env.VITE_PUBLIC_RENDERER_BUILD_MODE,
    isMobileDevice,
    onDeviceLost: (event) => screen?.recoverFrom(event),
    pixelRatio: resolveRendererTargetPixelRatio({ devicePixelRatio: window.devicePixelRatio, cap: 1 }),
    settleGraphics,
    search: window.location.search,
  });
  configureGltfTextureSupport(renderer);
  screen = new AppScreen(backend, wantsLessMotion);
  return screen;
}
