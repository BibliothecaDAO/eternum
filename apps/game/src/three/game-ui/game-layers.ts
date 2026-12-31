import { type LauncherSound, playLauncherSound } from "@/audio/launcher-sounds";
import { playSound } from "@/audio/sound-cues";
import { HUD_QUERIES } from "@/tokens";
import type { UiVoice } from "@/three/ui/ui-node";
import type { UiLayer } from "@/three/ui/ui-stage";
import { UiView, type UiViewStyle } from "@/three/ui/ui-view";
import { WindowMove } from "@/three/ui/window-move";

import { hudScaleFor, matchScaleFor } from "./hud-scale";
import { scaledPainter } from "./scaled-painter";

const VOICES: Record<UiVoice, LauncherSound> = {
  click: "ui.click",
  tab: "ui.tab",
  on: "ui.toggle_on",
  off: "ui.toggle_off",
  play: "ui.play_press",
};

const SOUNDS_APART_MS = 140;

type LayerSounds = Pick<UiViewStyle, "onVoice" | "onPoint"> & { onWindow?: (opens: boolean) => void };

const tickApart = (): (() => void) => {
  let lastAt = -Infinity;
  return () => {
    const now = performance.now();
    if (now - lastAt >= SOUNDS_APART_MS) playLauncherSound("ui.point");
    lastAt = now;
  };
};

const MATCH_SOUNDS: LayerSounds = { onVoice: (voice) => voice && playSound(VOICES[voice]) };

const oneSoundAPress = (): LayerSounds => {
  let heardAt = -Infinity;
  const hear = (sound: LauncherSound) => {
    heardAt = performance.now();
    playLauncherSound(sound);
  };
  return {
    onVoice: (voice = "click") => hear(VOICES[voice]),
    onPoint: tickApart(),
    onWindow: (opens) => {
      if (performance.now() - heardAt >= SOUNDS_APART_MS) hear(opens ? "ui.modal_open" : "ui.modal_close");
    },
  };
};

const GAME_LAYERS = ["labels", "losses", "frame", "panel", "popup", "notice", "tip"] as const;
type GameLayerName = (typeof GAME_LAYERS)[number];

interface GameLayer extends UiLayer {
  look?: UiViewStyle["look"];
  advance?(seconds: number): void;
  fit?(): void;
}

interface GameView {
  view: UiView;
  surface: HTMLElement;
  restyle(style: UiViewStyle): void;
  close(): void;
}

interface Size {
  width: number;
  height: number;
}

const depthOf = (name: GameLayerName): number => GAME_LAYERS.indexOf(name);

export class GameLayers {
  private open: readonly { name: GameLayerName; layer: GameLayer }[] = [];
  private kept: HTMLElement | null = null;
  private size: Size = { width: 0, height: 0 };
  private changed = false;
  private stand = 0;
  private readonly sizeFollowers = new Set<() => void>();

  constructor(
    private readonly hostStyle: string,
    readonly sounds: LayerSounds,
    private readonly scaleOf: (width: number, height: number) => number,
  ) {}

  private get host(): HTMLElement {
    return (this.kept ??= createHost(this.hostStyle));
  }

  get frameLook() {
    return this.open.findLast(({ name, layer }) => name === "frame" && layer.look !== undefined)?.layer.look;
  }

  get shown(): readonly UiLayer[] {
    return this.open.map(({ layer }) => layer);
  }

  get pageSize(): Readonly<Size> {
    return this.size;
  }

  get scale(): number {
    return window.matchMedia(HUD_QUERIES.desktop).matches ? this.scaleOf(this.size.width, this.size.height) : 1;
  }

  add(name: GameLayerName, layer: GameLayer): () => void {
    const added = { name, layer };
    this.open = [...this.open, added].toSorted((one, other) => depthOf(one.name) - depthOf(other.name));
    this.changed = true;
    return () => {
      this.open = this.open.filter((each) => each !== added);
      this.changed = true;
    };
  }

  takeChanged(): boolean {
    const { changed } = this;
    this.changed = false;
    return changed || (leavingWindows.size > 0 && windowsLeftJustNow(this).length > 0);
  }

  surfaceFor(name: GameLayerName): HTMLElement {
    const surface = document.createElement("div");
    surface.dataset.gameLayer = name;
    surface.style.cssText = `position:absolute;left:0;top:0;transform-origin:0 0;z-index:${depthOf(name)};`;
    this.fitSurface(surface);
    this.host.append(surface);
    return surface;
  }

  fitSurface(surface: HTMLElement): void {
    const { scale } = this;
    surface.style.width = `${this.size.width / scale}px`;
    surface.style.height = `${this.size.height / scale}px`;
    surface.style.transform = scale === 1 ? "" : `scale(${scale})`;
  }

  standIn(page: HTMLElement): () => void {
    const stand = ++this.stand;
    page.prepend(this.host);
    return () => {
      if (stand === this.stand) this.host.remove();
    };
  }

  resize(size: Size): void {
    if (size.width === this.size.width && size.height === this.size.height) return;
    this.size = { ...size };
    this.host.style.width = `${size.width}px`;
    this.host.style.height = `${size.height}px`;
    for (const { layer } of this.open) layer.fit?.();
    for (const changed of this.sizeFollowers) changed();
  }

  followSize(changed: () => void): () => void {
    this.sizeFollowers.add(changed);
    return () => this.sizeFollowers.delete(changed);
  }

  setShown(shown: boolean): void {
    this.host.style.display = shown ? "" : "none";
  }

  advance(seconds: number): void {
    for (const { layer } of this.open) layer.advance?.(seconds);
  }
}

function createHost(style: string): HTMLElement {
  const host = document.createElement("div");
  host.dataset.gameInterface = "";
  host.dataset.screenShake = "";
  host.style.cssText = `left:0;top:0;overflow:clip;${style}`;
  return host;
}

export const gameLayers = new GameLayers(
  "position:absolute;z-index:2;pointer-events:none;",
  MATCH_SOUNDS,
  matchScaleFor,
);
export const launcherLayers = new GameLayers(
  "position:fixed;z-index:40;touch-action:none;",
  oneSoundAPress(),
  hudScaleFor,
);

let forward: GameLayers = gameLayers;
const forwardFollowers = new Set<() => void>();

export const forwardLayers = {
  read: (): GameLayers => forward,
  follow: (changed: () => void): (() => void) => {
    forwardFollowers.add(changed);
    return () => forwardFollowers.delete(changed);
  },
  bring: (layers: GameLayers): void => {
    if (layers === forward) return;
    forward = layers;
    for (const changed of forwardFollowers) changed();
  },
};

const standView = (name: GameLayerName, style: UiViewStyle, layers: GameLayers) => {
  const surface = layers.surfaceFor(name);
  const heard = (worn: UiViewStyle) => ({ ...worn, onVoice: layers.sounds.onVoice, onPoint: layers.sounds.onPoint });
  const view = new UiView(surface, heard(style));
  let next: UiView | null = null;
  const layer: GameLayer = {
    look: style.look,
    draw: (painter) => {
      const scaled = scaledPainter(painter, layers.scale);
      if (!next?.comesWhole(scaled)) view.draw(scaled);
    },
    takeStale: () => view.takeStale(),
    advance: (seconds) => view.advance(seconds),
    fit: () => layers.fitSurface(surface),
  };
  const undraw = layers.add(name, layer);
  const restyle = (worn: UiViewStyle) => {
    layer.look = worn.look;
    view.restyle(heard(worn));
  };
  const letGo = () => {
    view.dispose();
    surface.remove();
  };
  const standUntil = (replacing: UiView) => (next = replacing);
  return { view, surface, restyle, letGo, undraw, standUntil };
};

export function openGameView(name: GameLayerName, style: UiViewStyle, layers: GameLayers = gameLayers): GameView {
  const { view, surface, restyle, letGo, undraw } = standView(name, style, layers);
  return {
    view,
    surface,
    restyle,
    close: () => {
      letGo();
      undraw();
    },
  };
}

interface LeavingWindow {
  layers: GameLayers;
  move: WindowMove;
  standUntil(next: UiView): void;
  forget(): void;
}

const leavingWindows = new Set<LeavingWindow>();

const windowsLeftJustNow = (layers: GameLayers): readonly LeavingWindow[] =>
  [...leavingWindows].filter((leaving) => leaving.layers === layers && leaving.move.leftJustNow);

export function openGameWindow(style: UiViewStyle, layers: GameLayers): GameView {
  const isStill = style.isStill?.() ?? false;
  let replaced = windowsLeftJustNow(layers);
  const move = new WindowMove({ startsOpen: isStill || replaced.length > 0 });
  const { view, surface, restyle, letGo, undraw, standUntil } = standView("popup", style, layers);
  replaced.forEach((leaving) => leaving.standUntil(view));
  const forgetReplaced = () => {
    replaced.forEach((leaving) => leaving.forget());
    replaced = [];
  };
  const showMove = () => view.openWindowBy(move.share);
  let stays = false;
  const stopMoving = layers.add("popup", {
    draw: () => {},
    takeStale: () => false,
    advance: (seconds) => {
      if (stays || view.isComing) return;
      forgetReplaced();
      if (isStill) move.finish();
      if (move.advance(seconds)) showMove();
      if (move.isGone) leaving.forget();
    },
  });
  const leaving: LeavingWindow = {
    layers,
    move,
    standUntil: (next) => {
      stays = true;
      standUntil(next);
    },
    forget: () => {
      leavingWindows.delete(leaving);
      stopMoving();
      undraw();
    },
  };
  const finish = () => {
    move.finish();
    showMove();
  };
  surface.addEventListener("pointerdown", finish, { capture: true });
  showMove();
  layers.sounds.onWindow?.(true);
  return {
    view,
    surface,
    restyle,
    close: () => {
      const wasSeen = !view.isComing;
      letGo();
      layers.sounds.onWindow?.(false);
      forgetReplaced();
      move.leave();
      leavingWindows.add(leaving);
      if (!wasSeen) leaving.forget();
    },
  };
}
