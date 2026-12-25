import { cubicBezier, interpolate } from "framer-motion";

import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { lookNow } from "@/three/game-ui/look-now";
import { FigureRoll } from "@/three/ui/figure-roll";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { stack, type UiBox, type UiMove } from "@/three/ui/ui-node";

import { EASE } from "./motion-scale";

const SPRITE_PX = 22;
const FLIGHT_MS = 500;
const STAGGER_MS = 18;
const GONE_MS = 80;
const RISE_MS = 1_000;
const RISE_PX = 48;
const RISE_POP_SHARE = 0.2;
const STILL_SHARE = 0.9;

interface Point {
  x: number;
  y: number;
}

interface Stand {
  centre: Point;
  scale: number;
  strength: number;
}

interface Sprite {
  icon: string;
  label: string;
  startsAt: number;
  arrivesMs: number;
  lastsMs: number;
  standAt: (passedMs: number) => Stand;
  onArrive?: () => void;
}

interface Track {
  times: number[];
  x: number[];
  y: number[];
  scale: number[];
  strength: number[];
  ease: ((share: number) => number)[];
}

const inCubic = cubicBezier(...EASE.inCubic);
const outQuart = cubicBezier(...EASE.outQuart);
const evenly = (share: number): number => share;

const along = ({ times, x, y, scale, strength, ease }: Track, lastsMs: number) => {
  const read = (values: number[]) => interpolate(times, values, { ease });
  const [across, down, size, seen] = [read(x), read(y), read(scale), read(strength)];
  return (passedMs: number): Stand => {
    const share = passedMs / lastsMs;
    return { centre: { x: across(share), y: down(share) }, scale: size(share), strength: seen(share) };
  };
};

class SpritesInAir {
  private readonly sprites = new Map<string, Sprite>();
  private readonly roll = new FigureRoll(() => false);
  private layer: { show: () => void; redraw: () => void; close: () => void } | null = null;
  private sent = 0;

  send(sprite: Sprite): void {
    const key = `sprite-${++this.sent}`;
    this.sprites.set(key, sprite);
    this.layer ??= this.openLayer();
    this.roll.play(key, sprite.startsAt, sprite.lastsMs);
    this.layer.show();
  }

  private openLayer() {
    const look = lookNow();
    const { view, close } = openGameView("panel", kitOf(look).viewStyle);
    const unfollow = this.roll.follow(() => this.advance());
    return {
      redraw: () => view.invalidate(),
      show: () =>
        view.show((width, height) =>
          stack(
            [...this.sprites].map(([key, sprite]) => spriteOn(look, key, sprite, { width, height })),
            { width, height, untouched: true, silent: true },
          ),
        ),
      close: () => {
        unfollow();
        close();
      },
    };
  }

  private advance(): void {
    const now = performance.now();
    const before = this.sprites.size;
    for (const [key, sprite] of this.sprites) {
      const passedMs = now - sprite.startsAt;
      if (passedMs >= sprite.arrivesMs) this.arrive(sprite);
      if (passedMs < sprite.lastsMs) continue;
      this.sprites.delete(key);
      this.roll.forget(key);
    }
    if (this.sprites.size === before) return this.layer?.redraw();
    if (this.sprites.size > 0) return this.layer?.show();
    this.layer?.close();
    this.layer = null;
  }

  private arrive(sprite: Sprite): void {
    const { onArrive } = sprite;
    sprite.onArrive = undefined;
    onArrive?.();
  }
}

const spriteOn = (look: HudLook, key: string, sprite: Sprite, page: { width: number; height: number }): UiBox => {
  const coin = { iconUrl: sprite.icon, size: SPRITE_PX };
  return stack([kitOf(look).floating(sprite.label, "gold", { coin })], {
    ...page,
    key,
    view: () => moveOf(sprite, performance.now() - sprite.startsAt),
  });
};

const moveOf = ({ standAt }: Sprite, passedMs: number): UiMove | null => {
  if (passedMs < 0) return null;
  const { centre, scale, strength } = standAt(passedMs);
  const corner = (SPRITE_PX / 2) * scale;
  return { x: centre.x / gameLayers.scale - corner, y: centre.y / gameLayers.scale - corner, scale, strength };
};

const inAir = new SpritesInAir();

const centreOf = (element: Element): Point => {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};

const flightTrack = (start: Point, finish: Point, popShare: number): Track => {
  const lift = Math.min(160, Math.abs(finish.x - start.x) * 0.3 + 60);
  const apex = {
    x: (start.x + finish.x) / 2,
    y: Math.max(SPRITE_PX / 2, Math.min(start.y, finish.y) - lift),
  };
  if (start.y - lift > finish.y) return risingTrack(start, finish, popShare);
  if (popShare === 0)
    return {
      times: [0, 0.5, 1],
      x: [start.x, apex.x, finish.x],
      y: [start.y, apex.y, finish.y],
      scale: [0.6, 1, 0.7],
      strength: [0, 1, 1],
      ease: [inCubic, inCubic],
    };
  return {
    times: [0, popShare, (1 + popShare) / 2, 1],
    x: [start.x, start.x, apex.x, finish.x],
    y: [start.y, start.y, apex.y, finish.y],
    scale: [0.6, 1.15, 1, 0.7],
    strength: [0, 1, 1, 1],
    ease: [outQuart, inCubic, inCubic],
  };
};

const risingTrack = (start: Point, finish: Point, popShare: number): Track => ({
  times: [0, popShare, 1],
  x: [start.x, start.x, finish.x],
  y: [start.y, start.y, finish.y],
  scale: [0.6, popShare === 0 ? 0.6 : 1.15, 0.7],
  strength: [0, popShare === 0 ? 0 : 1, 1],
  ease: [outQuart, inCubic],
});

interface Flight {
  from: Point;
  to: Element;
  icon: string;
  count: number;
  popMs?: number;
  onArrive?: () => void;
}

export const flySprites = ({ from, to, icon, count, popMs = 0, onArrive }: Flight): void => {
  if (wantsLessMotion()) return onArrive?.();
  const finish = centreOf(to);
  const arrivesMs = popMs + FLIGHT_MS;
  const now = performance.now();
  for (let index = 0; index < count; index += 1) {
    const start = { x: from.x + (index % 5) * 6 - 12, y: from.y };
    const flownAt = along(flightTrack(start, finish, popMs / arrivesMs), arrivesMs);
    inAir.send({
      icon,
      label: "",
      startsAt: now + index * STAGGER_MS,
      arrivesMs,
      lastsMs: arrivesMs + GONE_MS,
      standAt: (passedMs) =>
        passedMs < arrivesMs
          ? flownAt(passedMs)
          : { ...flownAt(arrivesMs), strength: Math.max(0, 1 - (passedMs - arrivesMs) / GONE_MS) },
      onArrive: index === 0 ? onArrive : undefined,
    });
  }
};

const riseTrack = ({ x, y }: Point): Track => ({
  times: [0, RISE_POP_SHARE, 1],
  x: [x, x, x],
  y: [y, y, y - RISE_PX],
  scale: [0.6, 1.15, 1],
  strength: [0, 1, 0],
  ease: [outQuart, inCubic],
});

const stillTrack = ({ x, y }: Point): Track => ({
  times: [0, STILL_SHARE, 1],
  x: [x, x, x],
  y: [y, y, y],
  scale: [1, 1, 1],
  strength: [1, 1, 0],
  ease: [evenly, evenly],
});

export const riseSprite = ({ at, icon, label }: { at: Point; icon: string; label: string }): void =>
  inAir.send({
    icon,
    label,
    startsAt: performance.now(),
    arrivesMs: RISE_MS,
    lastsMs: RISE_MS,
    standAt: along(wantsLessMotion() ? stillTrack(at) : riseTrack(at), RISE_MS),
  });
