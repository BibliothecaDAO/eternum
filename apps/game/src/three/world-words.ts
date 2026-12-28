import { gameLayers, openGameView } from "@/three/game-ui/game-layers";
import { lookNow } from "@/three/game-ui/look-now";
import { type Camera, Vector3 } from "three";

import type { HudLook } from "./ui/hud-look";
import { kitOf } from "./ui/ui-kit";
import { sizeWithin } from "./ui/ui-layout";
import { stack, type UiBox, type UiMove } from "./ui/ui-node";
import type { Rect } from "./map-plates/map-plate-layout";
import { centreBesideHud, hudRectsLabelsClear, openMapArea } from "./utils/labels/hud-clearance";

export type WordsFace = (look: HudLook, pointer: { x: number; below: boolean }) => UiBox;

interface ScreenPoint {
  x: number;
  y: number;
}

interface WorldWord {
  at: Vector3;
  face: WordsFace;
  lift: number;
  anchor: ScreenPoint | null;
  aside: number | null;
}

const ASIDE_GAP = 4;

const stepAside = (word: Rect, plates: readonly Rect[]): number => {
  const inItsWay = plates.filter(({ y, height }) => y < word.y + word.height && word.y < y + height);
  const isFree = (step: number) =>
    inItsWay.every(({ x, width }) => word.x + step + word.width <= x || x + width <= word.x + step);
  const steps = inItsWay.flatMap(({ x, width }) => [
    x - ASIDE_GAP - word.width - word.x,
    x + width + ASIDE_GAP - word.x,
  ]);
  return [0, ...steps].filter(isFree).toSorted((one, other) => Math.abs(one) - Math.abs(other))[0] ?? 0;
};

const isSamePoint = (one: ScreenPoint | null, other: ScreenPoint | null): boolean =>
  one?.x === other?.x && one?.y === other?.y;

export class WorldWords {
  private readonly shown: ReturnType<typeof openGameView>;
  private readonly words = new Map<string, WorldWord>();
  private readonly projected = new Vector3();
  private columns: readonly DOMRect[] = [];
  private changed = false;

  constructor(
    layer: "labels" | "losses" = "labels",
    private readonly platesOnScreen: () => readonly Rect[] = () => [],
  ) {
    this.shown = openGameView(layer, kitOf(lookNow()).viewStyle);
  }

  has(key: string): boolean {
    return this.words.has(key);
  }

  say(key: string, at: Vector3, face: WordsFace, lift = 0): void {
    const said = this.words.get(key);
    this.words.set(key, { at: at.clone(), face, lift, anchor: said?.anchor ?? null, aside: said?.aside ?? null });
    this.changed = true;
  }

  drop(key: string): void {
    if (this.words.delete(key)) this.changed = true;
  }

  clear(): void {
    this.words.clear();
    this.show();
  }

  hide(): void {
    for (const word of this.words.values()) word.anchor = null;
    this.shown.view.invalidate();
  }

  follow(camera: Camera): void {
    if (this.changed) this.show();
    if (this.words.size === 0) return;
    camera.updateMatrixWorld();
    if (!this.moveAnchors(camera)) return;
    this.columns = hudRectsLabelsClear();
    this.shown.view.invalidate();
  }

  dispose(): void {
    this.words.clear();
    this.shown.close();
  }

  private moveAnchors(camera: Camera): boolean {
    let moved = false;
    for (const word of this.words.values()) {
      const anchor = this.anchorOf(word.at, camera);
      if (isSamePoint(anchor, word.anchor)) continue;
      word.anchor = anchor;
      moved = true;
    }
    return moved;
  }

  private anchorOf(at: Vector3, camera: Camera): ScreenPoint | null {
    const { x, y, z } = this.projected.copy(at).project(camera);
    if (z < -1 || z > 1) return null;
    const { width, height } = gameLayers.pageSize;
    return { x: Math.round(((x + 1) / 2) * width), y: Math.round(((1 - y) / 2) * height) };
  }

  private show(): void {
    this.changed = false;
    this.shown.view.show((width, height) => {
      const look = lookNow();
      return stack(
        [...this.words].map(([key, word]) => this.placed(key, word, look, { width, height })),
        { width, height },
      );
    });
  }

  private placed(key: string, word: WorldWord, look: HudLook, page: { width: number; height: number }): UiBox {
    const pointer = { x: 0, below: false };
    const face = word.face(look, pointer);
    const size = sizeWithin(face, Infinity);
    const pressable = Boolean(face.element?.press);
    return stack([{ ...face, width: size.width }], {
      untouched: !pressable,
      key,
      ...page,
      view: (): UiMove | null => {
        if (!word.anchor) return null;
        const { scale } = gameLayers;
        const { width, height } = gameLayers.pageSize;
        const top = word.anchor.y - word.lift - size.height / 2;
        if (pressable) {
          const { x, y } = word.anchor;
          if (x < 0 || x > width || y < 0 || y > height) return null;
          const area = openMapArea({ width, height });
          const gap = 8;
          const left = Math.max(gap, Math.min(x - size.width / 2, width - size.width - gap));
          const bottom = area.bottom - gap - size.height;
          const ceiling = Math.max(
            gap,
            area.top + gap,
            ...this.columns
              .filter((c) => c.right > left && c.left < left + size.width && c.top < height / 2)
              .map((c) => c.bottom + gap),
          );
          pointer.x = x - left - size.width / 2;
          pointer.below = top < ceiling;
          const signTop = pointer.below ? y + word.lift - size.height / 2 : top;
          return {
            x: Math.round(left) / scale,
            y: Math.round(Math.min(bottom, Math.max(ceiling, signTop))) / scale,
            scale: 1 / scale,
          };
        }
        const left = centreBesideHud(word.anchor, size.width, width, this.columns) - size.width / 2;
        word.aside ??= stepAside(
          { x: left, y: top - size.height, width: size.width, height: size.height * 2 },
          this.platesOnScreen(),
        );
        return {
          x: Math.round(left + word.aside) / scale,
          y: Math.round(top) / scale,
          scale: 1 / scale,
        };
      },
    });
  }
}
