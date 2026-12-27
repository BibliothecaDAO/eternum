import { PerspectiveCamera, type Texture } from "three";

import type { HexPosition } from "@bibliothecadao/types";

import type { AppScreen } from "@/three/app-screen";
import { drawFirstTimeInSteps } from "@/three/first-draw-steps";
import { createPipelineCompiler } from "@/three/pipeline-compiler";
import { runRaceLoop } from "@/three/race/race-backend";
import PHONE_GRAPHICS_BUDGET from "@/three/phone-graphics-budget.json";
import { drawsOnAPhone, placesHeld, settledGraphics } from "@/three/render-profile";
import { setWorldOrigin, worldOrigin } from "@/three/world-origin";
import { requestFrameOrTimeout } from "@/utils/frame-or-timeout";
import { pageOpenedAfter } from "@/utils/page-navigation";

import { CameraFlight, OUTSIDE } from "./camera-flight";
import { type Pose, setCameraToPose } from "./camera-pose";
import { type Place, type PlaceFiles, type PlaceGate, placeScreen } from "./place";

interface Standing {
  files: PlaceFiles;
  phone: boolean;
  place: Place;
  camera: PerspectiveCamera;
  laidAround: HexPosition;
  stop: string;
  raising: Map<string, Promise<void>>;
  raised: Set<string>;
}

type Built = (share: number) => void;

interface Awaited {
  stop: string;
  built: Built;
}

interface Told {
  stop?: string;
  waits?(): void;
  progressed?(share: number): void;
  covered?(): void;
  stands?(place: Place, isFlying: boolean): void;
  lands?(): void;
}

const PIECE_MS = { seen: 4, covered: 40 } as const;
const LOADED_SHARE = 0.25;
const shareOf = ({ loaded, built }: { loaded: number; built: number }): number =>
  LOADED_SHARE * loaded + (1 - LOADED_SHARE) * built;
const BUILT_BEFORE_DRAWN = 0.5;
const STANDS_BEFORE_ITS_STOP = 0.6;
const SCENE_NAME = "launcher";
const PICTURE_WAITS_AT_MOST_MS = 2_000;
const CAMERA_REACH = { near: 0.1, far: 600 } as const;

const nextFrame = () => new Promise<void>((resolve) => void requestFrameOrTimeout(() => resolve()));

const inPieces = (pieceMs: () => number): (() => Promise<void>) => {
  let until = performance.now() + pieceMs();
  return async () => {
    if (performance.now() < until) return;
    await nextFrame();
    until = performance.now() + pieceMs();
  };
};

const isOnControl = ({ target }: Event): boolean =>
  target instanceof Element && target.closest("a, button, input, textarea, select, [role]") !== null;

const isEscape = (event: Event): boolean => event instanceof KeyboardEvent && event.key === "Escape";

const MB = 1024 * 1024;

export class Launcher {
  private standing: Standing | null = null;
  private behind: Standing | null = null;
  private goal: PlaceFiles | null = null;
  private goalBuilt: Built = () => {};
  private awaited: Awaited | null = null;
  private readonly waitForShow = new Set<() => void>();
  private readonly ahead = new Map<PlaceFiles, Promise<Standing | null>>();
  private readonly loads = new Map<PlaceFiles, Promise<void>>();
  private kept: readonly Standing[] = [];
  private stopLoop: (() => void) | null = null;
  private turn = 0;
  private hasOpened = false;
  private overBudget = false;
  private readonly travel: AppScreen["travel"];

  constructor(
    private readonly screen: AppScreen,
    private readonly emblemUrl: string,
  ) {
    this.travel = screen.travel;
    const cut = (event: Event) => {
      if (isOnControl(event) || (this.travel.flownTo !== null && isEscape(event))) return;
      this.travel.cut();
    };
    window.addEventListener("pointerdown", cut, { capture: true });
    window.addEventListener("keydown", cut, { capture: true });
    window.addEventListener("resize", () => this.fitCamera());
  }

  get graphicsBytes(): number {
    return this.screen.renderer.info.memory.total ?? 0;
  }

  private get matchBudgetBytes(): number {
    const { heldMb, bc7AddsMb } = PHONE_GRAPHICS_BUDGET;
    const unpacksToBc7 = this.screen.renderer.hasFeature?.("texture-compression-bc");
    return (heldMb["as the mist lifts over a match"] + (unpacksToBc7 ? bc7AddsMb : 0)) * MB;
  }

  get lastMatchWasOverBudget(): boolean {
    return this.overBudget;
  }

  isStandingOn(files: PlaceFiles): boolean {
    return Boolean(this.stopLoop) && this.standing !== null && this.standing === this.keptPlaceOf(files);
  }

  get hasLandBehind(): boolean {
    return this.behind !== null;
  }

  holds(files: PlaceFiles): boolean {
    return Boolean(this.keptPlaceOf(files));
  }

  async prepareCovered(places: readonly PlaceFiles[], stop: string, told: (share: number) => void): Promise<void> {
    const turn = ++this.turn;
    const isWanted = () => this.turn === turn;
    void this.screen.interface.readyTravel();
    const held = places
      .filter((files, index) => index === 0 || !drawsOnAPhone() || this.staysOnAPhone(files))
      .slice(0, placesHeld());
    const done = held.map(() => ({ loaded: 0, built: 0 }));
    const tell = (index: number, part: Partial<{ loaded: number; built: number }>) => {
      Object.assign(done[index]!, part);
      if (isWanted()) told(done.reduce((sum, place) => sum + shareOf(place), 0) / held.length);
    };
    const prepareOne = async (files: PlaceFiles, index: number) => {
      if (this.keptPlaceOf(files)) return tell(index, { loaded: 1, built: 1 });
      try {
        await this.load(files);
        tell(index, { loaded: 1 });
        const isEntered = index === 0 && stop !== OUTSIDE;
        const [land, room] = isEntered ? [STANDS_BEFORE_ITS_STOP, 1 - STANDS_BEFORE_ITS_STOP] : [1, 0];
        if (isWanted() && !this.keptPlaceOf(files))
          await this.build(files, isWanted, (built) => tell(index, { built: land * built }));
        const standing = this.keptPlaceOf(files);
        if (isEntered && isWanted() && standing)
          await this.raiseNow(standing, stop, (built) => tell(index, { built: land + room * built }));
        if (isEntered) tell(index, { built: 1 });
      } catch (error) {
        console.error("launcher_place_not_prepared", error);
      }
    };
    await Promise.all(held.map(prepareOne));
  }

  async goTo<Wanted extends Place>(files: PlaceFiles<Wanted>, told: Told = {}): Promise<Wanted | null> {
    const turn = ++this.turn;
    const isWanted = () => this.turn === turn;
    this.goal = files;
    this.goalBuilt = (share) => isWanted() && told.progressed?.(shareOf({ loaded: 1, built: share }));
    const { stop = OUTSIDE } = told;
    this.awaited = null;
    const kept = this.keptPlaceOf(files);
    if (kept && this.canFlyWithin(kept)) {
      if (!this.hasRaised(kept, stop)) told.waits?.();
      await this.raiseNow(kept, stop, this.goalBuilt);
      return isWanted() ? (this.flyWithin(kept, told) as Wanted) : null;
    }
    if (kept && kept === this.standing && kept.stop === stop && this.stopLoop && this.hasOpened && this.travel.isOpen) {
      told.stands?.(kept.place, false);
      return this.settleOn(kept, told) as Wanted;
    }
    if (kept) {
      await (kept === this.behind ? this.leavePlace() : this.closeMist());
      if (isWanted() && !this.hasRaised(kept, stop)) told.covered?.();
      if (isWanted()) await this.raiseNow(kept, stop, this.goalBuilt);
      return isWanted() ? ((await this.arriveAt(kept, told)) as Wanted | null) : null;
    }
    await Promise.all([
      this.load(files).then(() => isWanted() && told.progressed?.(LOADED_SHARE)),
      this.closeMist().then(() => isWanted() && this.stopLoop && told.covered?.()),
    ]);
    if (!isWanted()) return null;
    this.standing = null;
    const next = (await this.builtAhead(files)) ?? (await this.build(files, isWanted, this.goalBuilt));
    if (next && isWanted()) await this.raiseNow(next, stop, this.goalBuilt);
    return next && isWanted() ? ((await this.arriveAt(next, told)) as Wanted | null) : null;
  }

  private hasRaised({ place, raised }: Standing, stop: string): boolean {
    return raised.has(stop) || !place.stops?.toRaise.includes(stop);
  }

  private async raiseNow(standing: Standing, stop: string, built: Built): Promise<void> {
    if (this.hasRaised(standing, stop)) return;
    const awaited = { stop, built };
    this.awaited = awaited;
    setWorldOrigin(standing.laidAround);
    try {
      await this.raise(standing, stop);
    } finally {
      if (this.awaited === awaited) this.awaited = null;
    }
  }

  private async raiseTheRest(standing: Standing): Promise<void> {
    for (const stop of standing.place.stops?.toRaise ?? []) {
      await this.untilFreeFor(standing, stop);
      if (!this.kept.includes(standing)) return;
      await this.raise(standing, stop).catch((error: unknown) => console.error("launcher_stop_not_raised", error));
    }
  }

  private raise(standing: Standing, stop: string): Promise<void> {
    if (this.hasRaised(standing, stop)) return Promise.resolve();
    const { raising } = standing;
    const begun = raising.get(stop) ?? this.raiseUnseen(standing, stop).finally(() => raising.delete(stop));
    raising.set(stop, begun);
    return begun;
  }

  private async raiseUnseen(standing: Standing, stop: string): Promise<void> {
    const { place, camera, raised } = standing;
    const { interface: ui } = this.screen;
    const stops = place.stops!;
    const inTurn = inPieces(() => (this.stopLoop ? PIECE_MS.seen : PIECE_MS.covered));
    const breathe = async () => {
      await inTurn();
      await this.untilFreeFor(standing, stop);
    };
    const built = (share: number) => this.awaited?.stop === stop && this.awaited.built(share);
    const room = await stops.raise(stop, breathe);
    if (!room) return;
    built(BUILT_BEFORE_DRAWN);
    await drawFirstTimeInSteps(room, async (share) => {
      stops.drawUnseen(stop, (pose) => {
        setCameraToPose(camera, pose);
        ui.prepareFrame({ mainScene: place.scene, mainCamera: camera });
      });
      if (this.stopLoop) await nextFrame();
      built(BUILT_BEFORE_DRAWN + (1 - BUILT_BEFORE_DRAWN) * share);
      await breathe();
      return true;
    });
    raised.add(stop);
  }

  private isFreeFor(standing: Standing, stop: string): boolean {
    if (this.awaited) return this.awaited.stop === stop;
    return Boolean(this.stopLoop) && this.standing === standing && this.travel.rests;
  }

  private async untilFreeFor(standing: Standing, stop: string): Promise<void> {
    while (this.kept.includes(standing) && !this.isFreeFor(standing, stop))
      await (this.stopLoop ? nextFrame() : new Promise<void>((shown) => void this.waitForShow.add(shown)));
  }

  private canFlyWithin(kept: Standing): boolean {
    return Boolean(kept === this.standing && kept.place.stops && this.stopLoop && this.hasOpened && this.travel.canFly);
  }

  private flyWithin(standing: Standing, told: Told): Place {
    const { place, stop: from } = standing;
    const { stop: to = OUTSIDE } = told;
    if (this.travel.flownTo === to) this.travel.cut();
    else if (from !== to)
      this.travel.fly((flight) => flight?.turnedTo(to) ?? CameraFlight.from(from, to, place.stops!));
    standing.stop = to;
    told.stands?.(place, !this.travel.rests);
    return this.settleOn(standing, told);
  }

  skipFirstScreen(): void {
    this.hasOpened = true;
  }

  async waitInTheMist(): Promise<void> {
    const liftsTheFirstScreen = !this.hasOpened;
    this.hasOpened = true;
    this.turn += 1;
    this.goal = null;
    await this.closeMist();
    if (liftsTheFirstScreen) await this.screen.interface.nextPaint();
  }

  async leavePlace(): Promise<void> {
    const { standing } = this;
    if (!this.stopLoop) return;
    if (standing?.place.gate && this.travel.canFly) await this.goThrough(standing, standing.place.gate);
    else await this.travel.leave();
  }

  private async goThrough(standing: Standing, gate: PlaceGate): Promise<void> {
    const isAt = () => Boolean(this.stopLoop) && this.standing === standing && this.travel.isOpen;
    const until = performance.now() + PICTURE_WAITS_AT_MOST_MS;
    while (isAt() && !gate.isPictured && performance.now() < until) await nextFrame();
    if (!isAt()) return;
    if (!gate.isPictured) return this.travel.leave();
    this.travel.goIn();
    gate.enter();
    while (isAt() && !gate.isThrough) await nextFrame();
  }

  pictureMatch(isPictured: boolean): void {
    this.screen.pictureMatch(isPictured);
  }

  async showBehind(files: PlaceFiles | null, isWanted: () => boolean): Promise<void> {
    if (files) await this.buildBehind(files, isWanted);
    if (!isWanted()) return;
    this.behind = (files && this.keptPlaceOf(files)) ?? null;
    this.behind?.place.shown();
    this.fitCamera();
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
    if (drawsOnAPhone()) return;
    for (const filesOf of neighbours.slice(0, placesHeld() - 1)) {
      await this.untilQuiet();
      if (!isNear()) return;
      const files = await filesOf();
      if (this.keptPlaceOf(files) || this.ahead.has(files)) continue;
      await this.tellBuilding(
        files,
        this.buildOneAhead(files, () => isNear() || this.goal === files),
      );
    }
  }

  async buildBehind(files: PlaceFiles, isWanted: () => boolean): Promise<void> {
    if ((await this.builtAhead(files)) || !isWanted()) return;
    const isAwaited = () => isWanted() || this.goal === files;
    const building = this.load(files).then(() =>
      isAwaited() ? this.build(files, isAwaited, this.tellsTheGoal(files)) : null,
    );
    await this.tellBuilding(files, building);
  }

  private async tellBuilding(files: PlaceFiles, building: Promise<Standing | null>): Promise<void> {
    this.ahead.set(files, building);
    await building.finally(() => this.ahead.delete(files));
  }

  private async buildOneAhead(files: PlaceFiles, isWanted: () => boolean): Promise<Standing | null> {
    await this.load(files);
    await this.untilQuiet(() => this.goal === files);
    const hasRoom = this.goal === files || this.kept.length < placesHeld();
    return isWanted() && hasRoom ? this.build(files, isWanted, this.tellsTheGoal(files)) : null;
  }

  private tellsTheGoal(files: PlaceFiles): Built {
    return (share) => this.goal === files && this.goalBuilt(share);
  }

  private async builtAhead(files: PlaceFiles): Promise<Standing | null> {
    return this.keptPlaceOf(files) ?? (await this.ahead.get(files)?.catch(() => null)) ?? null;
  }

  pause(): void {
    this.turn += 1;
    this.goal = null;
    this.awaited = null;
    if (this.stopLoop) this.travel.cut();
    this.stopDrawing();
    this.screen.standPlace(false);
  }

  leaveLand(): void {
    this.pause();
    this.standing = null;
    this.behind = null;
    this.overBudget = false;
    this.giveBackWhatGoes();
    this.overBudget = settledGraphics()?.preferences.quality === "low" && this.graphicsBytes > this.matchBudgetBytes;
    if (this.overBudget) this.giveBackWhatGoes();
  }

  private giveBackWhatGoes(): void {
    const visited = this.kept.filter(({ files }) => !this.staysOnAPhone(files));
    this.kept = this.kept.filter(({ files }) => this.staysOnAPhone(files));
    visited.forEach(({ place }) => place.dispose());
    for (const files of [...this.loads.keys()].filter((loading) => !this.staysOnAPhone(loading))) {
      files.forget();
      this.loads.delete(files);
    }
  }

  private staysOnAPhone({ staysOnAPhone }: PlaceFiles): boolean {
    if (!staysOnAPhone || pageOpenedAfter() === "gpu-lost") return false;
    return staysOnAPhone === "always" || !this.overBudget;
  }

  private async load(files: PlaceFiles): Promise<void> {
    const loading = this.loads.get(files) ?? files.load();
    this.loads.set(files, loading);
    try {
      await loading;
    } catch (error) {
      this.loads.delete(files);
      throw error;
    }
  }

  private async untilQuiet(isUrgent = () => false): Promise<void> {
    while (this.stopLoop && !isUrgent() && !this.travel.rests) await nextFrame();
  }

  private keptPlaceOf(files: PlaceFiles): Standing | undefined {
    const { phone } = placeScreen();
    return this.kept.find((kept) => kept.files === files && kept.phone === phone);
  }

  private keepOnly(count: number): void {
    const leftLongestFirst = this.kept.filter((kept) => kept !== this.standing && kept !== this.behind);
    const visitedFirst = [
      ...leftLongestFirst.filter(({ files }) => !files.staysOnAPhone),
      ...leftLongestFirst.filter(({ files }) => files.staysOnAPhone),
    ];
    const givenBack = visitedFirst.slice(0, Math.max(0, this.kept.length - count));
    this.kept = this.kept.filter((kept) => !givenBack.includes(kept));
    givenBack.forEach(({ place }) => place.dispose());
  }

  private keepUnseen(standing: Standing): Standing {
    this.kept = [standing, ...this.kept];
    return standing;
  }

  private keepSeen(standing: Standing): Standing {
    this.kept = [...this.kept.filter((kept) => kept !== standing), standing];
    return standing;
  }

  private stand(standing: Standing): void {
    this.standing = this.keepSeen(standing);
    if (this.behind === standing) this.behind = null;
    if (standing.place.stops) setWorldOrigin(standing.laidAround);
    standing.place.shown();
  }

  private async build(files: PlaceFiles, isWanted: () => boolean, built?: Built): Promise<Standing | null> {
    try {
      return await this.buildLoaded(files, isWanted, built);
    } finally {
      this.loads.delete(files);
    }
  }

  private async buildLoaded(
    files: PlaceFiles,
    isWanted: () => boolean,
    built: Built = () => {},
  ): Promise<Standing | null> {
    const breathe = inPieces(() => (this.stopLoop ? PIECE_MS.seen : PIECE_MS.covered));
    const { phone } = placeScreen();
    const camera = new PerspectiveCamera(
      40,
      window.innerWidth / window.innerHeight,
      CAMERA_REACH.near,
      CAMERA_REACH.far,
    );
    this.keepOnly(placesHeld() - 1);
    const compile = createPipelineCompiler({ getRenderer: () => this.screen.compiler, getCamera: () => camera });
    const place = await files.build({
      compile,
      screen: placeScreen,
      emblemUrl: this.emblemUrl,
      breathe,
      isWanted,
      built: (share) => built(BUILT_BEFORE_DRAWN * share),
    });
    let isKept = false;
    try {
      const pose = place.stand(placeScreen());
      setCameraToPose(camera, pose);
      place.advance(0, pose);
      built(BUILT_BEFORE_DRAWN);
      if (isWanted()) await this.drawFirstTime(place, camera, isWanted, built, this.stopLoop ? nextFrame : breathe);
      isKept = isWanted();
      return isKept
        ? this.keepUnseen({
            files,
            phone,
            place,
            camera,
            laidAround: worldOrigin(),
            stop: OUTSIDE,
            raising: new Map(),
            raised: new Set(),
          })
        : null;
    } finally {
      if (!isKept) place.dispose();
    }
  }

  private async drawFirstTime(
    place: Place,
    camera: PerspectiveCamera,
    isWanted: () => boolean,
    built: Built,
    rest: () => Promise<void>,
  ): Promise<void> {
    await drawFirstTimeInSteps(place.scene, async (share) => {
      if (!isWanted()) return false;
      this.screen.interface.prepareFrame({ mainScene: place.scene, mainCamera: camera });
      await rest();
      built(BUILT_BEFORE_DRAWN + (1 - BUILT_BEFORE_DRAWN) * share);
      return true;
    });
  }

  private async arriveAt(next: Standing, told: Told): Promise<Place | null> {
    this.stand(next);
    const { place } = next;
    next.stop = told.stop ?? OUTSIDE;
    place.stops?.standAt(next.stop);
    if (this.hasOpened) this.travel.arrive(place.arrivesFrom);
    this.show();
    told.stands?.(place, false);
    if (this.hasOpened) return this.settleOn(next);
    const turn = this.turn;
    await this.screen.interface.drawnWhole();
    await place.whole?.();
    if (this.turn !== turn) return null;
    await this.open();
    return this.settleOn(next);
  }

  private settleOn(standing: Standing, told: Told = {}): Place {
    const turn = this.turn;
    void this.untilQuiet().then(() => {
      if (this.turn === turn) told.lands?.();
      if (!this.stopLoop || this.standing !== standing) return;
      standing.place.rested?.();
      void this.raiseTheRest(standing);
    });
    return standing.place;
  }

  private async open(): Promise<void> {
    this.hasOpened = true;
    this.travel.open();
    await this.screen.interface.nextPaint();
  }

  private show(): void {
    this.fitCamera();
    this.screen.standPlace(true);
    this.stopLoop ??= runRaceLoop(
      (seconds) => this.draw(seconds),
      (error) => this.stopAfter(error),
    );
    this.waitForShow.forEach((shown) => shown());
    this.waitForShow.clear();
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
  }

  private drawCovered(): void {
    this.screen.setLens(null);
    this.screen.interface.renderCovered(SCENE_NAME);
  }

  private drawPlace({ place, camera }: Standing, pose: Pose, seconds: number): void {
    const { screen } = this;
    setCameraToPose(camera, pose);
    place.gate?.show(this.pictureBehind(seconds));
    place.advance(seconds, pose);
    screen.setLens(place.lens?.(pose) ?? null);
    screen.interface.renderFrame({ mainScene: place.scene, mainCamera: camera, sceneName: SCENE_NAME });
  }

  private pictureBehind(seconds: number): Texture | null {
    const { behind, screen } = this;
    if (!behind || screen.matchPicture) return screen.matchPicture;
    const { place, camera } = behind;
    const pose = place.stand(placeScreen());
    setCameraToPose(camera, pose);
    place.advance(seconds, pose);
    return screen.interface.renderBehind({ mainScene: place.scene, mainCamera: camera }, place.lens?.(pose));
  }

  private fitCamera(): void {
    for (const standing of [this.standing, this.behind]) {
      if (!standing) continue;
      standing.camera.aspect = window.innerWidth / window.innerHeight;
      standing.camera.updateProjectionMatrix();
    }
  }
}
