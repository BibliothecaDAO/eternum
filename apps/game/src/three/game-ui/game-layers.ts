import type { SoundId } from "@/audio/config/registry";
import { playSound } from "@/audio/sound-cues";
import { useWorldAppearanceStore } from "@/hooks/store/use-world-appearance-store";
import { HUD_QUERIES } from "@/tokens";
import type { UiVoice } from "@/three/ui/ui-node";
import type { UiLayer } from "@/three/ui/ui-stage";
import { UiView, type UiViewStyle } from "@/three/ui/ui-view";

import { hudScaleFor } from "./hud-scale";
import { scaledPainter } from "./scaled-painter";

const VOICES: Record<UiVoice, SoundId> = {
  click: "ui.click",
  tab: "ui.tab",
  on: "ui.toggle_on",
  off: "ui.toggle_off",
};

const GAME_LAYERS = ["labels", "frame", "panel", "popup", "notice", "tip"] as const;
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

const scaleOf = ({ width, height }: Size): number =>
  window.matchMedia(HUD_QUERIES.desktop).matches ? hudScaleFor(width, height) : 1;

export class GameLayers {
  private open: readonly { name: GameLayerName; layer: GameLayer }[] = [];
  private kept: HTMLElement | null = null;
  private size: Size = { width: 0, height: 0 };
  private changed = false;
  private stand = 0;

  constructor(private readonly hostStyle: string) {}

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
    return scaleOf(this.size);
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

export const gameLayers = new GameLayers("position:absolute;z-index:2;pointer-events:none;");
export const launcherLayers = new GameLayers("position:fixed;z-index:40;touch-action:none;");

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

export function openGameView(name: GameLayerName, style: UiViewStyle, layers: GameLayers = gameLayers): GameView {
  const surface = layers.surfaceFor(name);
  const view = new UiView(surface, {
    ...style,
    onVoice: (voice) => playSound(VOICES[voice]),
    isStill: () => useWorldAppearanceStore.getState().reducedMotion,
  });
  const close = layers.add(name, {
    draw: (painter) => view.draw(scaledPainter(painter, layers.scale)),
    takeStale: () => view.takeStale(),
    advance: (seconds) => view.advance(seconds),
    fit: () => layers.fitSurface(surface),
  });
  return {
    view,
    surface,
    close: () => {
      close();
      view.dispose();
      surface.remove();
    },
  };
}
