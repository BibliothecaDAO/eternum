import { Box2, NearestFilter, NoColorSpace, Texture, Vector2 } from "three";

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
type Wanted = readonly [key: string, width: number, height: number, draw: Draw];

interface Room {
  left: number;
  top: number;
  right: number;
  height: number;
}

interface PendingSprite {
  sprite: UiSprite;
  row: Room;
  draw: Draw;
}

const UI_ATLAS_PX = 2048;
const TALLEST_PX = UI_ATLAS_PX * 2;
const MARGIN_PX = 1;
export const UI_SPRITE_MAX_PX = UI_ATLAS_PX - MARGIN_PX * 2;
const ROW_STEP_PX = 8;
const SHARED_ROW_MOST = 2;

export class UiAtlas {
  private sheet = bareSheet(UI_ATLAS_PX);
  private height = UI_ATLAS_PX;
  private sprites = new Map<string, UiSprite>();
  private wanted: Wanted[] = [];
  private rooms = [wholeSheet(UI_ATLAS_PX)];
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
    this.sheet = bareSheet(this.height);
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
    this.wanted.push([key, width, height, draw]);
    const place = this.reserve(width + MARGIN_PX * 2, height + MARGIN_PX * 2);
    if (!place) return null;
    const sprite = { left: place.left + MARGIN_PX, top: place.top + MARGIN_PX, width, height };
    this.sprites.set(key, sprite);
    this.pending.push({ sprite, row: place.row, draw });
    return sprite;
  }

  placeTallestFirst(): void {
    const tallestFirst = this.wanted.toSorted(
      ([, width, height], [, otherWidth, otherHeight]) => otherHeight - height || otherWidth - width,
    );
    this.empty();
    for (const drawing of tallestFirst) this.sprite(...drawing);
  }

  empty(): void {
    this.sprites = new Map();
    this.wanted = [];
    this.rooms = [wholeSheet(this.height)];
    this.pending = [];
  }

  flush(): void {
    for (const batch of this.batches()) this.upload(batch);
    this.pending = [];
  }

  dispose(): void {
    this.sheet.dispose();
  }

  private reserve(width: number, height: number): { left: number; top: number; row: Room } | null {
    const tall = Math.ceil(height / ROW_STEP_PX) * ROW_STEP_PX;
    const room = this.lowestRoomFor(width, tall);
    if (!room) return null;
    const row = room.height > tall * SHARED_ROW_MOST ? this.rowOf(room, tall) : room;
    const { left, top } = row;
    if (row.height > tall) this.rooms.push({ left, top: top + tall, right: left + width, height: row.height - tall });
    row.left += width;
    return { left, top, row };
  }

  private lowestRoomFor(width: number, tall: number): Room | undefined {
    return this.rooms
      .filter(({ left, right, height }) => height >= tall && right - left >= width)
      .toSorted((one, other) => one.height - other.height)[0];
  }

  private rowOf(room: Room, tall: number): Room {
    const row = { ...room, height: tall };
    const rest = { ...room, top: room.top + tall, height: room.height - tall };
    this.rooms = [...this.rooms.filter((other) => other !== room), row, rest];
    return row;
  }

  private batches(): PendingSprite[][] {
    const byRow = new Map<Room, PendingSprite[]>();
    for (const pending of this.pending) {
      const batch = byRow.get(pending.row) ?? [];
      batch.push(pending);
      byRow.set(pending.row, batch);
    }
    return [...byRow.values()];
  }

  private upload(batch: readonly PendingSprite[]): void {
    const left = Math.min(...batch.map(({ sprite }) => sprite.left)) - MARGIN_PX;
    const right = Math.max(...batch.map(({ sprite }) => sprite.left + sprite.width)) + MARGIN_PX;
    const top = batch[0]!.sprite.top - MARGIN_PX;
    const height = Math.max(...batch.map(({ sprite }) => sprite.height)) + MARGIN_PX * 2;
    const width = right - left;
    const { texture: strip, context: pen } = paintedStrip(width, height);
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

const wholeSheet = (height: number): Room => ({ left: 0, top: 0, right: UI_ATLAS_PX, height });

function bareSheet(height: number): Texture {
  const sheet = new Texture({ width: UI_ATLAS_PX, height });
  sheet.name = "interface atlas";
  sheet.source.dataReady = false;
  sheet.needsUpdate = true;
  unfilter(sheet);
  return sheet;
}

function paintedStrip(width: number, height: number): PaintedTexture {
  const strip = createPaintedTexture(width, height, "interface strip");
  unfilter(strip.texture);
  return strip;
}

function unfilter(texture: Texture): void {
  texture.colorSpace = NoColorSpace;
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
}
