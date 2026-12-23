import { PerspectiveCamera } from "three";

import { HUD_QUERIES } from "@/tokens";
import type { AppScreen } from "@/three/app-screen";
import { drawFirstTimeInSteps } from "@/three/first-draw-steps";
import { createPipelineCompiler } from "@/three/pipeline-compiler";
import { runRaceLoop } from "@/three/race/race-backend";
import {
  drawAtQuality,
  isQualityOpen,
  keepQuality,
  settledGraphics,
  settledRenderProfile,
} from "@/three/render-profile";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";

import { type Pose, setCameraToPose } from "./camera-pose";
import { FramePace } from "./fair-quality";
import type { Place, PlaceFiles, PlaceScreen } from "./place";

interface Standing {
  files: PlaceFiles;
  phone: boolean;
  place: Place;
  camera: PerspectiveCamera;
}

interface Told {
  loaded?(): void;
  covered?(): void;
}

const PIECE_MS = 4;
const SCENE_NAME = "launcher";
const CAMERA_REACH = { near: 0.1, far: 600 } as const;

const nextFrame = () => new Promise<void>((resolve) => void requestFrameOrTimeout(() => resolve()));

const inPieces = (): (() => Promise<void>) => {
  let until = performance.now() + PIECE_MS;
  return async () => {
    if (performance.now() < until) return;
    await nextFrame();
    until = performance.now() + PIECE_MS;
  };
};

const placeScreen = (): PlaceScreen => ({
  width: window.innerWidth,
  height: window.innerHeight,
  phone: !window.matchMedia(HUD_QUERIES.desktop).matches,
});

const isOnControl = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea, select, [role]") !== null;

export class Launcher {
  private standing: Standing | null = null;
  private goal: PlaceFiles | null = null;
  private readonly ahead = new Map<PlaceFiles, Promise<Standing | null>>();
  private readonly kept = new Set<Standing>();
  private stopLoop: (() => void) | null = null;
  private turn = 0;
  private pace: FramePace | null = null;
  private building = 0;
  private hasOpened = false;
  private readonly travel: AppScreen["travel"];

  constructor(
    private readonly screen: AppScreen,
    private readonly emblemUrl: string,
  ) {
    this.travel = screen.travel;
    void screen.interface.readyTravel();
    const cut = (event: Event) => {
      if (!isOnControl(event)) this.travel.cut();
    };
    window.addEventListener("pointerdown", cut, { capture: true });
    window.addEventListener("keydown", cut, { capture: true });
    window.addEventListener("resize", () => this.fitCamera());
  }

  async goTo<Built extends Place>(files: PlaceFiles<Built>, told: Told = {}): Promise<Built | null> {
    const turn = ++this.turn;
    const isWanted = () => this.turn === turn;
    this.goal = files;
    const kept = this.keptPlaceOf(files);
    if (kept) {
      await this.closeMist();
      return isWanted() ? (this.arriveAt(kept) as Built) : null;
    }
    await Promise.all([
      files.load().then(() => isWanted() && told.loaded?.()),
      this.closeMist().then(() => isWanted() && this.stopLoop && told.covered?.()),
    ]);
    if (!isWanted()) return null;
    const next = (await this.builtAhead(files)) ?? (await this.build(files, isWanted));
    return next && isWanted() ? (this.arriveAt(next) as Built) : null;
  }

  async leavePlace(): Promise<void> {
    if (this.stopLoop) await this.travel.leave();
  }

  private async closeMist(): Promise<void> {
    if (!this.stopLoop) {
      this.travel.cover();
      if (this.hasOpened) this.show();
    }
    await this.travel.leave();
  }

  endTravel(): void {
    this.travel.cut();
  }

  async buildAhead(neighbours: readonly (() => Promise<PlaceFiles>)[], isNear: () => boolean): Promise<void> {
    for (const filesOf of neighbours.slice(0, settledRenderProfile().standingPlaces - 1)) {
      await this.untilQuiet();
      if (!isNear()) return;
      const files = await filesOf();
      if (this.keptPlaceOf(files) || this.ahead.has(files)) continue;
      const building = this.buildOneAhead(files, () => isNear() || this.goal === files);
      this.ahead.set(files, building);
      await building.finally(() => this.ahead.delete(files));
    }
  }

  private async buildOneAhead(files: PlaceFiles, isWanted: () => boolean): Promise<Standing | null> {
    await files.load();
    await this.untilQuiet(() => this.goal === files);
    const hasRoom = this.goal === files || this.kept.size < settledRenderProfile().standingPlaces;
    return isWanted() && hasRoom ? this.build(files, isWanted) : null;
  }

  private async builtAhead(files: PlaceFiles): Promise<Standing | null> {
    return this.keptPlaceOf(files) ?? (await this.ahead.get(files)?.catch(() => null)) ?? null;
  }

  pause(): void {
    this.turn += 1;
    this.goal = null;
    if (this.stopLoop) this.travel.cut();
    this.stopDrawing();
    this.screen.standPlace(false);
  }

  leaveLand(): void {
    this.pause();
    this.standing = null;
    this.keepOnly(0);
    this.ahead.forEach((_building, files) => files.forget());
  }

  private async untilQuiet(isUrgent = () => false): Promise<void> {
    while (this.stopLoop && !isUrgent() && (!this.travel.rests || this.pace)) await nextFrame();
  }

  private keptPlaceOf(files: PlaceFiles): Standing | undefined {
    const { phone } = placeScreen();
    return [...this.kept].find((kept) => kept.files === files && kept.phone === phone);
  }

  private keepOnly(count: number): void {
    const oldestFirst = [...this.kept].filter((kept) => kept !== this.standing);
    for (const kept of oldestFirst.slice(0, Math.max(0, this.kept.size - count))) {
      this.kept.delete(kept);
      kept.place.dispose();
    }
  }

  private keep(standing: Standing): Standing {
    this.kept.delete(standing);
    this.kept.add(standing);
    return standing;
  }

  private stand(standing: Standing): void {
    this.standing = this.keep(standing);
    standing.place.shown();
  }

  private async build(files: PlaceFiles, isWanted: () => boolean): Promise<Standing | null> {
    const breathe = inPieces();
    const { phone } = placeScreen();
    const camera = new PerspectiveCamera(
      40,
      window.innerWidth / window.innerHeight,
      CAMERA_REACH.near,
      CAMERA_REACH.far,
    );
    this.keepOnly(settledRenderProfile().standingPlaces - 1);
    const compile = createPipelineCompiler({ getRenderer: () => this.screen.compiler, getCamera: () => camera });
    this.building += 1;
    try {
      const place = await files.build({ compile, screen: placeScreen, emblemUrl: this.emblemUrl, breathe, isWanted });
      const pose = place.stand(placeScreen());
      setCameraToPose(camera, pose);
      place.advance(0, pose);
      if (isWanted()) await this.drawFirstTime(place, camera, isWanted);
      const standing = { files, phone, place, camera };
      if (isWanted()) return this.keep(standing);
      place.dispose();
      return null;
    } finally {
      this.building -= 1;
    }
  }

  private async drawFirstTime(place: Place, camera: PerspectiveCamera, isWanted: () => boolean): Promise<void> {
    await drawFirstTimeInSteps(place.scene, async () => {
      if (!isWanted()) return false;
      this.screen.interface.prepareFrame({ mainScene: place.scene, mainCamera: camera });
      await nextFrame();
      return true;
    });
  }

  private arriveAt(next: Standing): Place {
    this.stand(next);
    const { place } = next;
    const opening = this.hasOpened ? undefined : place.opening?.(placeScreen());
    this.hasOpened = true;
    if (opening) this.travel.open(opening);
    else this.travel.arrive(place.arrivesFrom);
    this.show();
    return place;
  }

  private show(): void {
    this.fitCamera();
    this.pace = isQualityOpen() ? new FramePace() : null;
    this.screen.standPlace(true);
    this.stopLoop ??= runRaceLoop(
      settledRenderProfile().maxFps,
      (seconds) => this.draw(seconds),
      (error) => this.stopAfter(error),
    );
  }

  private stopDrawing(): void {
    this.stopLoop?.();
    this.stopLoop = null;
  }

  private stopAfter(error: unknown): void {
    this.stopDrawing();
    this.travel.cover();
    console.error("launcher_place_failed", error);
  }

  private draw(seconds: number): void {
    const { standing, screen, travel } = this;
    if (screen.isLost) return;
    travel.advance(seconds);
    screen.interface.showTravel(travel.look);
    screen.interface.advance(seconds);
    if (travel.isCovered || !standing) this.drawCovered();
    else this.drawPlace(standing, travel.poseFrom(standing.place.stand(placeScreen())), seconds);
    if (travel.rests && this.building === 0) this.watchPace(seconds);
    else this.pace?.restart();
  }

  private drawCovered(): void {
    this.screen.setLens(null);
    this.screen.interface.renderCovered(SCENE_NAME);
  }

  private drawPlace({ place, camera }: Standing, pose: Pose, seconds: number): void {
    const { screen } = this;
    setCameraToPose(camera, pose);
    place.advance(seconds, pose);
    screen.setLens(place.lens?.(pose) ?? null);
    screen.interface.renderFrame({ mainScene: place.scene, mainCamera: camera, sceneName: SCENE_NAME });
  }

  private watchPace(seconds: number): void {
    const graphics = settledGraphics();
    const fair = graphics && this.pace?.watch(seconds, graphics.preferences.quality);
    if (!fair) return;
    if ("next" in fair) {
      this.screen.drawAt(drawAtQuality(fair.next).visuals);
      this.stopDrawing();
      return this.show();
    }
    this.pace = null;
    keepQuality();
  }

  private fitCamera(): void {
    const camera = this.standing?.camera;
    if (!camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
}
