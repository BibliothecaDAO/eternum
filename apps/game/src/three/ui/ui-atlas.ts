import { Box2, type CanvasTexture, NearestFilter, NoColorSpace, type Texture, Vector2 } from "three";

import { createPaintedTexture, type PaintedTexture } from "@/three/utils/painted-texture";

export interface UiSprite {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface UiAtlasRenderer {
  initTexture(texture: Texture): void;
  copyTextureToTexture(from: Texture, to: Texture, region: Box2 | null, at: Vector2 | null): void;
}

type Draw = (pen: CanvasRenderingContext2D) => void;

interface Shelf {
  top: number;
  height: number;
  right: number;
}

interface PendingSprite {
  sprite: UiSprite;
  draw: Draw;
}

const UI_ATLAS_PX = 2048;
const TALLEST_PX = UI_ATLAS_PX * 2;
const MARGIN_PX = 1;
export const UI_SPRITE_MAX_PX = UI_ATLAS_PX - MARGIN_PX * 2;
const SHELF_STEP_PX = 8;
const SHARED_SHELF_MOST = 2;

export class UiAtlas {
  private sheet = paintedSheet(UI_ATLAS_PX, UI_ATLAS_PX, "interface atlas").texture;
  private height = UI_ATLAS_PX;
  private sprites = new Map<string, UiSprite>();
  private shelves: Shelf[] = [];
  private pending: PendingSprite[] = [];

  constructor(private readonly renderer: UiAtlasRenderer) {
    renderer.initTexture(this.sheet);
  }

  get texture(): Texture {
    return this.sheet;
  }

  grow(): boolean {
    if (this.height === TALLEST_PX) return false;
    this.sheet.dispose();
    this.height = TALLEST_PX;
    this.sheet = paintedSheet(UI_ATLAS_PX, this.height, "interface atlas").texture;
    this.renderer.initTexture(this.sheet);
    this.empty();
    return true;
  }

  sourceOf({ left, top, width, height }: UiSprite): readonly [number, number, number, number] {
    return [left / UI_ATLAS_PX, top / this.height, width / UI_ATLAS_PX, height / this.height];
  }

  sprite(key: string, width: number, height: number, draw: Draw): UiSprite | null {
    const known = this.sprites.get(key);
    if (known) return known;
    const place = this.reserve(width + MARGIN_PX * 2, height + MARGIN_PX * 2);
    if (!place) return null;
    const sprite = { left: place.left + MARGIN_PX, top: place.top + MARGIN_PX, width, height };
    this.sprites.set(key, sprite);
    this.pending.push({ sprite, draw });
    return sprite;
  }

  empty(): void {
    this.sprites = new Map();
    this.shelves = [];
    this.pending = [];
  }

  flush(): void {
    for (const batch of this.batches()) this.upload(batch);
    this.pending = [];
  }

  dispose(): void {
    this.sheet.dispose();
  }

  private reserve(width: number, height: number): { left: number; top: number } | null {
    const tall = Math.ceil(height / SHELF_STEP_PX) * SHELF_STEP_PX;
    const open = this.shortestShelfFor(width, tall);
    const last = this.shelves.at(-1);
    const top = last ? last.top + last.height : 0;
    const hasRoom = top + tall <= this.height && width <= UI_ATLAS_PX;
    if (open && (open.height <= tall * SHARED_SHELF_MOST || !hasRoom)) {
      open.right += width;
      return { left: open.right - width, top: open.top };
    }
    if (!hasRoom) return null;
    this.shelves.push({ top, height: tall, right: width });
    return { left: 0, top };
  }

  private shortestShelfFor(width: number, tall: number): Shelf | undefined {
    return this.shelves
      .filter((shelf) => shelf.height >= tall && shelf.right + width <= UI_ATLAS_PX)
      .sort((one, other) => one.height - other.height)[0];
  }

  private batches(): PendingSprite[][] {
    const byShelf = new Map<number, PendingSprite[]>();
    for (const pending of this.pending) {
      const batch = byShelf.get(pending.sprite.top) ?? [];
      batch.push(pending);
      byShelf.set(pending.sprite.top, batch);
    }
    return [...byShelf.values()];
  }

  private upload(batch: readonly PendingSprite[]): void {
    const left = Math.min(...batch.map(({ sprite }) => sprite.left)) - MARGIN_PX;
    const right = Math.max(...batch.map(({ sprite }) => sprite.left + sprite.width)) + MARGIN_PX;
    const top = batch[0]!.sprite.top - MARGIN_PX;
    const height = Math.max(...batch.map(({ sprite }) => sprite.height)) + MARGIN_PX * 2;
    const width = right - left;
    const { texture: strip, context: pen } = paintedSheet(width, height, "interface strip");
    for (const { sprite, draw } of batch) {
      pen.save();
      pen.translate(sprite.left - left, MARGIN_PX);
      pen.beginPath();
      pen.rect(0, 0, sprite.width, sprite.height);
      pen.clip();
      draw(pen);
      pen.restore();
    }
    this.renderer.copyTextureToTexture(
      strip,
      this.sheet,
      new Box2(new Vector2(0, 0), new Vector2(width, height)),
      new Vector2(left, top),
    );
    strip.dispose();
  }
}

function paintedSheet(width: number, height: number, name: string): PaintedTexture {
  const sheet = createPaintedTexture(width, height, name);
  unfilter(sheet.texture);
  return sheet;
}

function unfilter(texture: CanvasTexture): void {
  texture.colorSpace = NoColorSpace;
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
}
