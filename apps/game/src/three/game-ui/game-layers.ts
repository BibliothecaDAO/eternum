import type { SoundId } from "@/audio/config/registry";
import { playSound } from "@/audio/sound-cues";
import { HUD_QUERIES } from "@/tokens";
import type { SkinName } from "@/three/ui/ui-skin";
import type { UiVoice } from "@/three/ui/ui-node";
import type { UiLayer } from "@/three/ui/ui-stage";
import { UiView, type UiViewStyle } from "@/three/ui/ui-view";
import { WindowMove } from "@/three/ui/window-move";

import { hudScaleFor } from "./hud-scale";
import { scaledPainter } from "./scaled-painter";

const VOICES: Record<UiVoice, SoundId> = {
  click: "ui.click",
  tab: "ui.tab",
  on: "ui.toggle_on",
  off: "ui.toggle_off",
  play: "ui.play_press",
};

const TICKS_APART_MS = 140;

type LayerSounds = Pick<UiViewStyle, "onVoice" | "onPoint"> & { onWindow?: (opens: boolean) => void };

const soundOf = (voice: UiVoice | undefined): void => {
  if (voice) playSound(VOICES[voice]);
};

const tickApart = (): (() => void) => {
  let lastAt = -Infinity;
  return () => {
    const now = performance.now();
    if (now - lastAt >= TICKS_APART_MS) playSound("ui.point");
    lastAt = now;
  };
};

const MATCH_SOUNDS: LayerSounds = { onVoice: soundOf };
const LAUNCHER_SOUNDS: LayerSounds = {
  onVoice: (voice = "click") => soundOf(voice),
  onPoint: tickApart(),
  onWindow: (opens) => playSound(opens ? "ui.modal_open" : "ui.modal_close"),
};

const GAME_LAYERS = ["labels", "losses", "frame", "panel", "popup", "notice", "tip"] as const;
type GameLayerName = (typeof GAME_LAYERS)[number];

interface GameLayer extends UiLayer {
  advance?(seconds: number): void;
  fit?(): void;
}

interface GameView {
  view: UiView;
  surface: HTMLElement;
  close(): void;
}

interface Size {
  width: number;
  height: number;
}

const depthOf = (name: GameLayerName): number => GAME_LAYERS.indexOf(name);

const scaleOf = ({ width, height }: Size, face: SkinName): number =>
  window.matchMedia(HUD_QUERIES.desktop).matches ? hudScaleFor(width, height, face) : 1;

export class GameLayers {
  private open: readonly { name: GameLayerName; layer: GameLayer }[] = [];
  private kept: HTMLElement | null = null;
  private size: Size = { width: 0, height: 0 };
  private changed = false;
  private stand = 0;

  constructor(
    private readonly hostStyle: string,
    readonly sounds: LayerSounds,
    private readonly face: SkinName,
  ) {}

  private get host(): HTMLElement {
    return (this.kept ??= createHost(this.hostStyle));
  }

  get shown(): readonly UiLayer[] {
    return this.open.map(({ layer }) => layer);
  }

  get pageSize(): Readonly<Size> {
    return this.size;
  }

  get scale(): number {
    return scaleOf(this.size, this.face);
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
    return changed;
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

export const gameLayers = new GameLayers("position:absolute;z-index:2;pointer-events:none;", MATCH_SOUNDS, "match");
export const launcherLayers = new GameLayers(
  "position:fixed;z-index:40;touch-action:none;",
  LAUNCHER_SOUNDS,
  "launcher",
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
  const view = new UiView(surface, { ...style, onVoice: layers.sounds.onVoice, onPoint: layers.sounds.onPoint });
  let isGone = false;
  const undraw = layers.add(name, {
    draw: (painter) => view.draw(scaledPainter(painter, layers.scale)),
    takeStale: () => view.takeStale(),
    advance: (seconds) => {
      view.advance(seconds);
      if (isGone && !view.isLeaving) undraw();
    },
    fit: () => layers.fitSurface(surface),
  });
  const letGo = () => {
    view.dispose();
    surface.remove();
  };
  const leave = () => {
    isGone = true;
    view.vanish();
    if (!view.isLeaving) undraw();
  };
  return { view, surface, letGo, leave };
};

export function openGameView(name: GameLayerName, style: UiViewStyle, layers: GameLayers = gameLayers): GameView {
  const { view, surface, letGo, leave } = standView(name, style, layers);
  return {
    view,
    surface,
    close: () => {
      letGo();
      leave();
    },
  };
}

interface LeavingWindow {
  layers: GameLayers;
  move: WindowMove;
  forget(): void;
}

const leavingWindows = new Set<LeavingWindow>();

const replacesAWindow = (layers: GameLayers): boolean => {
  const replaced = [...leavingWindows].filter((leaving) => leaving.layers === layers && leaving.move.leftJustNow);
  replaced.forEach((leaving) => leaving.forget());
  return replaced.length > 0;
};

export function openGameWindow(style: UiViewStyle, layers: GameLayers): GameView {
  const isStill = style.isStill?.() ?? false;
  const move = new WindowMove({ startsOpen: isStill || replacesAWindow(layers) });
  const { view, surface, letGo, leave } = standView("popup", style, layers);
  const showMove = () => view.openWindowBy(move.share);
  const stopMoving = layers.add("popup", {
    draw: () => {},
    takeStale: () => false,
    advance: (seconds) => {
      if (move.advance(seconds)) showMove();
      if (move.isGone) leaving.forget();
    },
  });
  const leaving: LeavingWindow = {
    layers,
    move,
    forget: () => {
      leavingWindows.delete(leaving);
      stopMoving();
      leave();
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
    close: () => {
      letGo();
      layers.sounds.onWindow?.(false);
      move.leave();
      leavingWindows.add(leaving);
      if (isStill) leaving.forget();
    },
  };
}
