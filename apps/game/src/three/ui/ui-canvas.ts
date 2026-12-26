import {
  BufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  Vector2,
} from "three";
import {
  attribute,
  clamp,
  float,
  floor,
  Fn,
  If,
  length,
  max,
  min,
  mix,
  positionGeometry,
  step,
  texture,
  time,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node, type TextureNode } from "three/webgpu";

import { areasOf, drawnPixels, type UiBounds } from "./changed-areas";
import { UI_SPRITE_MAX_PX, UiAtlas, type UiAtlasRenderer, type UiSprite } from "./ui-atlas";
import { fainter, type UiColor, type UiImage, type UiMove, type UiPaint, type UiRing, type UiText } from "./ui-node";
import { burstNode, glintNode, insideNode, mistClock, mistNode } from "./ui-mist";
import type { UiMistShown } from "./ui-mist-look";
import { cutOf, drawPicture, writeLine } from "./ui-pen";
import { STONE_PICTURE } from "../constants/kit-pictures";
import { cutRendered, cutTile, renderedBox, shownScale, tileBox, type TilePiece, type UiRendered } from "./ui-tile";
import { drawTile, tileDrawnSize, tileMargin } from "./ui-tile-pen";
import { textOverhang, textWidth, typeKeyOf } from "./ui-type";
import type { UiClip, UiFade, UiPainter } from "./ui-view";

export interface UiStageSize {
  width: number;
  height: number;
  ratio: number;
  sceneRatio: number;
  origin: readonly [left: number, top: number];
}

const FIELDS = [
  "uiRect",
  "uiSource",
  "uiFill",
  "uiFillTo",
  "uiBorder",
  "uiShape",
  "uiClip",
  "uiOutline",
  "uiFade",
] as const;
const FLOATS_PER_FIELD = 4;
const STRIDE = FIELDS.length * FLOATS_PER_FIELD;
const FIRST_CAPACITY = 1024;
const UNFADED: UiFade = { from: 0, before: 0, to: 0, after: 0 };
const CLEAR: UiColor = [0, 0, 0, 0];
const WHOLE: UiColor = [1, 1, 1, 1];
const TALLEST_LETTERS = 1.5;
const STILL: UiMove = { x: 0, y: 0, scale: 1 };
const RASTER_STEPS = 16;
const TURNS_A_SECOND = 1;
const HALF_ROOT_THREE = Math.sqrt(3) / 2;
const LUMINANCE = [0.2126, 0.7152, 0.0722] as const;
const KIND = { plate: 0, sprite: 1, ring: 2, mist: 3, glint: 4, inside: 5, burst: 6 } as const;

interface Mark {
  x: number;
  y: number;
  width: number;
  height: number;
  across?: boolean;
  source?: readonly [number, number, number, number];
  fill: UiColor;
  fillTo?: UiColor;
  border?: UiColor;
  kind: (typeof KIND)[keyof typeof KIND];
  radius?: number;
  edge?: number;
  soft?: number;
  hexagon?: boolean;
  dash?: UiPaint["borderDash"];
}

type UiArea = Pick<Mark, "x" | "y" | "width" | "height">;
type PieceMark = Pick<Mark, "fill" | "fillTo" | "border" | "kind" | "soft" | "radius" | "dash" | "edge">;

const SPRITE = { grey: 1, rim: 2 } as const;
const PICTURE_SILENCE_LIMIT_MS = 5_000;

const isRound = (radius: number, width: number, height: number): boolean => radius * 2 >= Math.min(width, height);

export class UiCanvas implements UiPainter {
  readonly mesh: Mesh;
  readonly strength = uniform(1);
  private readonly size = uniform(new Vector2(1, 1));
  private readonly origin = uniform(new Vector2(0, 0));
  private readonly ratioNode = uniform(1);
  private readonly clock = mistClock();
  private readonly atlas: UiAtlas;
  private readonly sheet: TextureNode;
  private readonly pictures = new Map<string, HTMLImageElement>();
  private readonly arriving = new Set<Promise<void>>();
  private data = new Float32Array(FIRST_CAPACITY * STRIDE);
  private geometry = instancesOf(this.data);
  private count = 0;
  private ratio = 1;
  private raster = 1;
  private stretch = 1;
  private move = STILL;
  private drawnStrength = 1;
  private full = false;
  private hasTurningRing = false;
  private lacksPicture = false;
  private taken: Float32Array | null = null;

  constructor(
    renderer: UiAtlasRenderer,
    private readonly onPicture: () => void,
  ) {
    this.atlas = new UiAtlas(renderer);
    this.sheet = texture(this.atlas.texture);
    this.mesh = new Mesh(this.geometry, this.createMaterial());
    this.mesh.frustumCulled = false;
  }

  resize({ width, height, ratio, origin: [left, top] }: UiStageSize): void {
    if (ratio !== this.ratio) this.atlas.empty();
    this.taken = null;
    this.ratio = this.raster = ratio;
    this.ratioNode.value = ratio;
    this.size.value.set(width, height);
    this.origin.value.set(this.snap(left), this.snap(top));
  }

  get turns(): boolean {
    return this.hasTurningRing;
  }

  paint(draw: (painter: UiPainter) => void): void {
    this.fill(draw);
    if (this.full) {
      this.taken = null;
      this.atlas.empty();
      this.fill(draw);
    }
    if (this.full) this.fillLarger(draw);
    this.atlas.flush();
    this.geometry.instanceCount = this.count;
    this.markWritten();
  }

  takeChanged(): UiBounds[] {
    const { taken } = this;
    const written = this.data.slice(0, this.count * STRIDE);
    this.taken = written;
    if (!taken || this.hasTurningRing) return [this.wholePage()];
    const changed: UiBounds[] = [];
    for (let at = 0; at < Math.max(taken.length, written.length); at += STRIDE) {
      if (isSameMark(taken, written, at)) continue;
      if (at < taken.length) changed.push(boundsOfMark(taken, at));
      if (at < written.length) changed.push(boundsOfMark(written, at));
    }
    return areasOf(changed).map((area) => this.inTarget(area));
  }

  private wholePage(): UiBounds {
    const { x: width, y: height } = this.size.value;
    return { left: 0, top: 0, ...drawnPixels({ width, height, ratio: this.ratio }) };
  }

  private inTarget({ left, top, right, bottom }: UiBounds): UiBounds {
    const { x, y } = this.origin.value;
    const page = this.wholePage();
    const within = (value: number, most: number) => Math.min(most, Math.max(0, value));
    return {
      left: within(Math.floor((left + x) * this.ratio) - 1, page.right),
      top: within(Math.floor((top + y) * this.ratio) - 1, page.bottom),
      right: within(Math.ceil((right + x) * this.ratio) + 1, page.right),
      bottom: within(Math.ceil((bottom + y) * this.ratio) + 1, page.bottom),
    };
  }

  moved(by: UiMove, draw: () => void): void {
    const { move, raster, stretch, drawnStrength } = this;
    const scale = move.scale * by.scale;
    const [x, y] = [move.x + by.x * move.scale, move.y + by.y * move.scale];
    this.move = scale === 1 ? { x: this.snap(x), y: this.snap(y), scale } : { x, y, scale };
    this.drawnStrength *= by.strength ?? 1;
    if (by.strength !== undefined) this.stretch *= by.scale;
    else {
      this.stretch = 1;
      this.raster = this.ratio * Math.max(1 / RASTER_STEPS, Math.round(scale * RASTER_STEPS) / RASTER_STEPS);
    }
    draw();
    this.move = move;
    this.raster = raster;
    this.stretch = stretch;
    this.drawnStrength = drawnStrength;
  }

  plate(x: number, y: number, width: number, height: number, paint: UiPaint, clip: UiClip): void {
    const { fill = CLEAR, fillTo = fill, border = CLEAR, borderWidth = 0, radius = 0, glow } = paint;
    const box = this.snapped(x, y, width, height);
    const round = Math.min(radius, width / 2, height / 2);
    if (glow)
      this.write(
        {
          ...grown(box, glow.radius),
          fill: glow.color,
          kind: KIND.plate,
          radius: round + glow.radius,
          hexagon: paint.hexagon,
          soft: glow.radius,
        },
        clip,
      );
    if (paint.rendered) {
      const { url, mask } = paint.rendered;
      const area = { x, y, width, height };
      const drawn = this.rendered(area, paint.rendered, url);
      if (drawn) {
        this.pieces(drawn.pieces, drawn.sprite, clip);
        if (borderWidth > 0 && mask !== undefined && !isRound(round, width, height))
          this.rim(area, paint.rendered, mask, border, clip);
        else if (borderWidth > 0)
          this.write(
            {
              ...box,
              fill: CLEAR,
              border,
              radius: round,
              edge: borderWidth,
              hexagon: paint.hexagon,
              kind: KIND.plate,
            },
            clip,
          );
        return;
      }
    }
    const face = {
      fill,
      fillTo,
      across: paint.fillAcross,
      border,
      radius: round,
      edge: borderWidth,
      hexagon: paint.hexagon,
      dash: paint.borderDash,
    };
    this.write({ ...box, ...face, kind: KIND.plate }, clip);
  }

  mist(x: number, y: number, width: number, height: number, shown: UiMistShown, clip: UiClip): void {
    const { look, radius, hexagon, touch, rendered } = shown;
    if (rendered) return this.glint({ x, y, width, height }, rendered, shown, clip);
    this.write(
      {
        ...grown(this.snapped(x, y, width, height), look.reach),
        source: [touch.from, touch.to, touch.at, touch.sweptAt],
        fill: CLEAR,
        fillTo: look.light,
        border: look.glow,
        kind: look.bursts ? KIND.burst : KIND.mist,
        radius: Math.min(radius, width / 2, height / 2),
        edge: look.reach,
        hexagon,
      },
      clip,
    );
  }

  ring(x: number, y: number, ring: UiRing, clip: UiClip): void {
    const box = this.snapped(x, y, ring.width, ring.height);
    if (ring.turns) this.hasTurningRing = true;
    this.write(
      {
        ...box,
        fill: ring.color,
        fillTo: ring.track,
        kind: KIND.ring,
        radius: ring.turns ? TURNS_A_SECOND : 0,
        edge: ring.thickness,
        soft: ring.share,
      },
      clip,
    );
  }

  line(x: number, y: number, line: string, node: UiText, clip: UiClip): void {
    const { style } = node;
    const { raster } = this;
    const overhang = textOverhang(line, style);
    const before = 2 + Math.ceil(overhang.left * raster);
    const width = before + Math.ceil((textWidth(line, style) + overhang.right) * raster) + 2;
    const height = Math.ceil(style.line * raster);
    const beyond = Math.ceil((Math.max(0, style.size * TALLEST_LETTERS - style.line) / 2) * raster);
    const write = (pen: CanvasRenderingContext2D, left: number, top: number) => {
      pen.fillStyle = "#ffffff";
      writeLine(pen, line, style, raster, left, top);
    };
    const key = `${typeKeyOf(style, raster)}|${style.line}|${line}`;
    for (const { color, radius, x: right = 0, y: down = 0 } of style.glow ?? []) {
      const blur = Math.ceil(radius * raster);
      const reach = blur + beyond;
      const [left, top] = [x + right - (before + reach) / raster, y + down - reach / raster];
      const [wide, tall] = [width + reach * 2, height + reach * 2];
      const tint: UiColor = [color[0], color[1], color[2], color[3] * node.color[3]];
      this.sprite(`${key}|${radius}`, left, top, wide, tall, tint, clip, (pen) => {
        pen.beginPath();
        pen.rect(0, 0, wide, tall);
        pen.clip();
        pen.shadowColor = "#ffffff";
        pen.shadowBlur = blur;
        pen.shadowOffsetX = wide;
        write(pen, before + reach - wide, reach);
      });
    }
    const [left, top] = [x - before / raster, y - beyond / raster];
    this.sprite(key, left, top, width, height + beyond * 2, node.color, clip, (pen) => write(pen, before, beyond));
  }

  image(x: number, y: number, node: UiImage, clip: UiClip): void {
    const picture = this.picture(node.url);
    if (!picture) return;
    const cut = cutOf(node, this.raster);
    const { width, height, radius, cut: corner, covers, across, down } = cut;
    const { bright = 1, opacity = 1 } = node;
    const tint: UiColor = [bright, bright, bright, opacity];
    const key = `${node.url}|${width}|${height}|${radius}|${corner}|${covers}|${across}|${down}`;
    for (const left of tileStarts(width))
      for (const top of tileStarts(height)) {
        const wide = Math.min(UI_SPRITE_MAX_PX, width - left);
        const tall = Math.min(UI_SPRITE_MAX_PX, height - top);
        const [tileX, tileY] = [x + left / this.raster, y + top / this.raster];
        const draw = (pen: CanvasRenderingContext2D) => {
          pen.beginPath();
          pen.rect(0, 0, wide, tall);
          pen.clip();
          pen.translate(-left, -top);
          drawPicture(pen, picture, cut);
        };
        this.sprite(`${key}|${left}|${top}`, tileX, tileY, wide, tall, tint, clip, draw, node.grey);
      }
  }

  holds({ url, mask, tile }: UiRendered): boolean {
    if (tile) return this.picture(STONE_PICTURE) !== null;
    if (mask !== undefined) this.picture(mask);
    return this.picture(url) !== null;
  }

  hasAllOf(draw: () => void): boolean {
    const { count, hasTurningRing, lacksPicture } = this;
    this.lacksPicture = false;
    draw();
    const hasAll = !this.lacksPicture;
    this.count = count;
    this.hasTurningRing = hasTurningRing;
    this.lacksPicture ||= lacksPicture;
    return hasAll;
  }

  private rendered(box: UiArea, plate: UiRendered, url: string) {
    if (plate.tile) return this.tiled(box, plate.tile, url === plate.mask ? "mask" : plate.tile.state, url);
    const picture = this.picture(url);
    if (!picture) return null;
    const whole = { width: picture.naturalWidth, height: picture.naturalHeight };
    const { x, y, width, height } = renderedBox(box, plate, whole);
    const tall = Math.round(whole.height * shownScale(box, plate) * this.raster);
    if (tall < 1) return null;
    const drawn = { width: Math.round((whole.width * tall) / whole.height), height: tall };
    const sprite = this.atlas.sprite(`rendered|${url}|${tall}`, drawn.width, drawn.height, (pen) => {
      pen.imageSmoothingQuality = "high";
      pen.drawImage(picture, 0, 0, drawn.width, drawn.height);
    });
    if (!sprite) {
      this.full = true;
      return null;
    }
    const placed = this.inPixels(x, y, width, height, 0);
    return { sprite, placed, pieces: cutRendered(placed, plate, whole, drawn) };
  }

  private tiled(
    box: UiArea,
    tile: NonNullable<UiRendered["tile"]>,
    state: Parameters<typeof drawTile>[1]["state"],
    key: string,
  ) {
    const stone = this.picture(STONE_PICTURE);
    if (!stone) return null;
    const { raster } = this;
    const shown = tileDrawnSize(tile, box);
    const inPixels = (side: number) => Math.min(UI_SPRITE_MAX_PX, Math.round((side + tileMargin(tile) * 2) * raster));
    const drawn = { width: inPixels(shown.width), height: inPixels(shown.height) };
    if (drawn.width < 1 || drawn.height < 1) return null;
    const sprite = this.atlas.sprite(`${key}|${drawn.width}|${drawn.height}`, drawn.width, drawn.height, (pen) =>
      drawTile(pen, { ...tile, state }, shown, raster, stone),
    );
    if (!sprite) {
      this.full = true;
      return null;
    }
    const { x, y, width, height } = tileBox(box, tile);
    const placed = this.inPixels(x, y, width, height, 0);
    return { sprite, placed, pieces: cutTile(placed, tile, box, drawn, raster) };
  }

  private rim(box: UiArea, plate: UiRendered, mask: string, color: UiColor, clip: UiClip): void {
    const drawn = this.rendered(box, plate, mask);
    if (drawn) this.pieces(drawn.pieces, drawn.sprite, clip, { fill: color, kind: KIND.sprite, edge: SPRITE.rim });
  }

  private glint(box: UiArea, plate: UiRendered, { look, touch, head }: UiMistShown, clip: UiClip): void {
    const drawn = plate.mask === undefined ? null : this.rendered(box, plate, plate.mask);
    if (!drawn) return;
    const { x, y, width, height } = drawn.placed;
    if (look.inside && head) {
      const { x: movedX, y: movedY, scale } = this.move;
      const [left, top] = [movedX + box.x * scale, movedY + box.y * scale];
      const [from, to] = head.words;
      this.pieces(drawn.pieces, drawn.sprite, clip, {
        kind: KIND.inside,
        fill: look.light,
        fillTo: look.glow,
        border: [top, left, left + box.width * scale, touch.at],
        radius: top + head.foot * scale,
        dash: [left + from * scale, left + to * scale],
      });
    }
    const [start, span] = [(x + y / 2) / this.ratio, (width + height / 2) / this.ratio];
    this.pieces(drawn.pieces, drawn.sprite, clip, {
      kind: KIND.glint,
      fill: look.glow,
      fillTo: [touch.from, touch.to, touch.at, 1],
      border: [start, span, 0, look.firelit ? 1 : 0],
      soft: touch.sweptAt,
    });
  }

  private inPixels(x: number, y: number, width: number, height: number, out: number) {
    const { x: right, y: down, scale } = this.move;
    const pixel = (value: number) => Math.round(value * this.ratio);
    const [left, top] = [pixel(right + (x - out) * scale), pixel(down + (y - out) * scale)];
    const [end, foot] = [pixel(right + (x + width + out) * scale), pixel(down + (y + height + out) * scale)];
    return { x: left, y: top, width: end - left, height: foot - top };
  }

  private pieces(
    pieces: readonly TilePiece[],
    sprite: UiSprite,
    clip: UiClip,
    drawnAs: PieceMark = { fill: WHOLE, kind: KIND.sprite },
  ): void {
    const shown = this.onScreen(clip);
    for (const { x, y, width, height, source } of pieces) {
      const from = { ...source, left: sprite.left + source.left, top: sprite.top + source.top };
      this.put(
        {
          x: x / this.ratio,
          y: y / this.ratio,
          width: width / this.ratio,
          height: height / this.ratio,
          source: this.atlas.sourceOf(from),
          ...drawnAs,
        },
        shown,
      );
    }
  }

  dispose(): void {
    this.atlas.dispose();
    this.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }

  private fillLarger(draw: (painter: UiPainter) => void): void {
    if (this.atlas.grow()) {
      this.sheet.value = this.atlas.texture;
      this.fill(draw);
    }
    if (this.full) {
      this.atlas.placeTallestFirst();
      this.fill(draw);
    }
    if (this.full) console.error("The interface shows more drawings than its picture holds; some are missing");
  }

  private fill(draw: (painter: UiPainter) => void): void {
    this.count = 0;
    this.full = false;
    this.hasTurningRing = false;
    draw(this);
  }

  private markWritten(): void {
    const { data } = this.geometry.getAttribute(FIELDS[0]) as InterleavedBufferAttribute;
    data.clearUpdateRanges();
    data.addUpdateRange(0, this.count * STRIDE);
    data.needsUpdate = true;
  }

  private picture(url: string): HTMLImageElement | null {
    const known = this.pictures.get(url);
    if (known?.complete) return known.naturalWidth > 0 ? known : null;
    this.lacksPicture = true;
    this.askFor(url);
    return null;
  }

  askFor(url: string): void {
    if (this.pictures.has(url)) return;
    const picture = new Image();
    picture.decoding = "async";
    const arrived = new Promise<void>((settle) => {
      picture.addEventListener("load", () => settle(), { once: true });
      picture.addEventListener("error", () => settle(), { once: true });
    }).then(() => {
      this.arriving.delete(arrived);
      this.onPicture();
    });
    this.arriving.add(arrived);
    picture.src = url;
    this.pictures.set(url, picture);
  }

  get awaitsPictures(): boolean {
    return this.arriving.size > 0;
  }

  async picturesArrived(): Promise<boolean> {
    while (this.awaitsPictures) if (!(await this.nextPictureArrived())) return false;
    return true;
  }

  private nextPictureArrived(): Promise<boolean> {
    return new Promise((settle) => {
      const silence = setTimeout(() => settle(false), PICTURE_SILENCE_LIMIT_MS);
      void Promise.race(this.arriving).then(() => {
        clearTimeout(silence);
        settle(true);
      });
    });
  }

  private sprite(
    key: string,
    x: number,
    y: number,
    width: number,
    height: number,
    tint: UiColor,
    clip: UiClip,
    draw: (pen: CanvasRenderingContext2D) => void,
    grey = false,
  ): void {
    const sprite = this.atlas.sprite(key, width, height, draw);
    if (!sprite) {
      this.full = true;
      return;
    }
    const { move } = this;
    const [left, top] = [this.snap(move.x + x * move.scale), this.snap(move.y + y * move.scale)];
    const shown = this.stretch / this.ratio;
    const box = { x: left, y: top, width: width * shown, height: height * shown };
    this.put(
      { ...box, source: this.atlas.sourceOf(sprite), fill: tint, kind: KIND.sprite, edge: grey ? SPRITE.grey : 0 },
      this.onScreen(clip),
    );
  }

  private snap(value: number): number {
    return Math.round(value * this.ratio) / this.ratio;
  }

  private snapped(x: number, y: number, width: number, height: number) {
    if (this.move.scale !== 1) return { x, y, width, height };
    const left = this.snap(x);
    const top = this.snap(y);
    return { x: left, y: top, width: this.snap(x + width) - left, height: this.snap(y + height) - top };
  }

  private onScreen({ left, top, right, bottom, radius = 0, fade = UNFADED }: UiClip): Required<UiClip> {
    const { x, y, scale } = this.move;
    return {
      left: x + left * scale,
      top: y + top * scale,
      right: x + right * scale,
      bottom: y + bottom * scale,
      radius: radius * scale,
      fade: {
        from: (fade.across ? x : y) + fade.from * scale,
        before: fade.before * scale,
        to: (fade.across ? x : y) + fade.to * scale,
        after: fade.after * scale,
        across: fade.across,
      },
    };
  }

  private write(mark: Mark, clip: UiClip): void {
    const { x, y, scale } = this.move;
    const { radius = 0, edge = 0, soft = 0, dash } = mark;
    const moved = {
      ...mark,
      x: x + mark.x * scale,
      y: y + mark.y * scale,
      width: mark.width * scale,
      height: mark.height * scale,
      radius: radius * scale,
      edge: edge * scale,
      soft: mark.kind === KIND.plate ? soft * scale : soft,
      dash: dash && ([dash[0] * scale, dash[1] * scale] as const),
    };
    this.put(moved, this.onScreen(clip));
  }

  private put(mark: Mark, clip: Required<UiClip>): void {
    if ((this.count + 1) * STRIDE > this.data.length) this.grow();
    const { x, y, width, height, across } = mark;
    const [fill, fillTo, border] = [mark.fill, mark.fillTo ?? mark.fill, mark.border ?? CLEAR].map((color) =>
      this.faded(color),
    );
    const source = mark.source ?? [across ? -1 : 1, 0, 0, 0];
    const shape = [mark.kind, mark.radius ?? 0, mark.edge ?? 0, mark.soft ?? 0];
    const fields = [
      [x, y, width, height],
      source,
      fill!,
      fillTo!,
      border!,
      shape,
      [clip.left, clip.top, clip.right, clip.bottom],
      [clip.radius, mark.hexagon ? 1 : 0, ...(mark.dash ?? [0, 0])],
      fadeField(clip.fade),
    ];
    fields.forEach((field, index) => this.data.set(field, this.count * STRIDE + index * FLOATS_PER_FIELD));
    this.count += 1;
  }

  private faded(color: UiColor): UiColor {
    return this.drawnStrength === 1 ? color : fainter(color, this.drawnStrength);
  }

  private grow(): void {
    const larger = new Float32Array(this.data.length * 2);
    larger.set(this.data);
    this.data = larger;
    this.geometry.dispose();
    this.geometry = instancesOf(larger);
    this.mesh.geometry = this.geometry;
  }

  private dashed(local: Vec2Node, half: Vec2Node, outline: Vec4Node): Node<"float"> {
    const turn = local.y.atan(local.x);
    const side = floor(turn.div(Math.PI / 3).add(0.5));
    const back = side.mul(-Math.PI / 3);
    const upSide = local.x.mul(back.sin()).add(local.y.mul(back.cos()));
    const along = mix(turn.mul(half.x), side.mul(half.y).add(upSide), outline.y);
    const drawn = outline.z;
    const period = max(drawn.add(outline.w), 0.001);
    const at = along.sub(period.mul(floor(along.div(period))));
    const inDash = clamp(drawn.sub(at).mul(this.ratioNode).add(0.5), 0, 1).mul(
      clamp(at.mul(this.ratioNode).add(0.5), 0, 1),
    );
    return mix(1, inDash, step(0.001, drawn));
  }

  private createMaterial(): MeshBasicNodeMaterial {
    const field = (name: (typeof FIELDS)[number]) => attribute<"vec4">(name, "vec4");
    const rect = field("uiRect");
    const corner = positionGeometry.xy;
    const point = varying(rect.xy.add(corner.mul(rect.zw)), "uiPoint");
    const local = varying(corner.sub(0.5).mul(rect.zw), "uiLocal");
    const half = varying(rect.zw.mul(0.5), "uiHalf");
    const across = varying(corner, "uiAcross");
    const [source, fill, fillTo, border, shape, clip, outline, fade] = FIELDS.slice(1).map((name) =>
      varying(field(name), `${name}Shown`),
    );
    const placed = rect.xy.add(corner.mul(rect.zw)).add(this.origin).div(this.size);
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    material.vertexNode = vec4(placed.x.mul(2).sub(1), float(1).sub(placed.y.mul(2)), 0, 1);
    material.colorNode = Fn(() => {
      const kind = shape!.x;
      const radius = shape!.y;
      const turnsASecond = shape!.y;
      const edge = shape!.z;
      const soft = shape!.w;
      const corners = local.abs().sub(half.sub(radius));
      const boxed = length(max(corners, vec2(0)))
        .add(min(max(corners.x, corners.y), 0))
        .sub(radius);
      const hexed = max(local.x.abs(), local.x.abs().mul(0.5).add(local.y.abs().mul(HALF_ROOT_THREE))).sub(half.x);
      const outside = mix(boxed, hexed, outline!.y);
      const crisp = clamp(float(0.5).sub(outside.mul(this.ratioNode)), 0, 1);
      const shade = clamp(outside.negate().div(max(soft, 0.001)), 0, 1);
      const besideItsBox = clamp(outside.add(soft).add(1).mul(this.ratioNode).add(0.5), 0, 1);
      const covered = mix(crisp, shade.mul(shade).mul(besideItsBox), step(0.001, soft).mul(step(kind, 0.5)));
      const inner = clamp(outside.add(edge).mul(this.ratioNode).add(0.5), 0, 1)
        .mul(step(0.001, edge))
        .mul(this.dashed(local, half, outline!));
      const along = mix(across.y, across.x, step(source!.x, 0));
      const face = mix(fill!, fillTo!, along);
      const under = face.a.mul(border!.a.oneMinus());
      const together = border!.a.add(under);
      const line = border!.rgb.mul(border!.a).add(face.rgb.mul(under)).div(max(together, 0.001));
      const edged = mix(face, vec4(line, together), inner);
      const plate = vec4(edged.rgb, edged.a.mul(covered));

      const far = length(local);
      const band = clamp(half.x.sub(far).mul(this.ratioNode).add(0.5), 0, 1).mul(
        clamp(far.sub(half.x.sub(edge)).mul(this.ratioNode).add(0.5), 0, 1),
      );
      const turn = local.x
        .atan(local.y.negate())
        .div(Math.PI * 2)
        .sub(time.mul(turnsASecond))
        .fract();
      const arc = mix(fillTo!, fill!, step(turn, soft).mul(step(0.0001, soft)));
      const ring = vec4(arc.rgb, arc.a.mul(band));

      const seen = this.sheet.sample(source!.xy.add(across.mul(source!.zw)));
      const grey = seen.rgb.dot(vec3(...LUMINANCE));
      const painted = vec4(mix(seen.rgb, vec3(grey), step(SPRITE.grey, edge)), seen.a).mul(fill!);
      const rim = vec4(fill!.rgb, fill!.a.mul(seen.r));
      const sprite = mix(painted, rim, step(SPRITE.rim, edge));

      const shown = mix(mix(plate, sprite, step(0.5, kind)), ring, step(1.5, kind)).toVar();
      If(kind.greaterThan(5.5), () => {
        shown.assign(burstNode({ local, half, point, light: fillTo!, still: source!.z }, this.clock));
      })
        .ElseIf(kind.greaterThan(4.5), () => {
          const mist = {
            point,
            face: seen.g,
            light: fill!,
            glow: fillTo!,
            within: border!,
            headFoot: radius,
            words: outline!.zw,
          };
          shown.assign(insideNode(mist, this.clock));
        })
        .ElseIf(kind.greaterThan(3.5), () => {
          const light = {
            point,
            metal: seen.r,
            face: seen.g,
            light: fill!,
            touch: fillTo!,
            sweptAt: soft,
            across: border!,
          };
          shown.assign(glintNode(light, this.clock));
        })
        .ElseIf(kind.greaterThan(2.5), () => {
          const [light, glow, touch] = [fillTo!, border!, source!];
          const shape = { radius, reach: edge, hexagon: outline!.y };
          shown.assign(mistNode({ local, half, point, light, glow, touch, ...shape }, this.ratioNode, this.clock));
        });
      const inClip = step(clip!.x, point.x)
        .mul(step(clip!.y, point.y))
        .mul(step(point.x, clip!.z))
        .mul(step(point.y, clip!.w));
      const clipHalf = clip!.zw.sub(clip!.xy).mul(0.5);
      const clipCorner = point.sub(clip!.xy).sub(clipHalf).abs().sub(clipHalf.sub(outline!.x));
      const beyond = length(max(clipCorner, vec2(0))).sub(outline!.x);
      const inCorner = mix(1, clamp(float(0.5).sub(beyond.mul(this.ratioNode)), 0, 1), step(0.001, outline!.x));
      const fromEnd = (distance: Node<"float">, band: Node<"float">) =>
        mix(1, clamp(distance.div(max(band, 0.001)), 0, 1), step(0.001, band));
      const goesAcross = step(fade!.z.add(0.001), fade!.x);
      const at = mix(point.y, point.x, goesAcross);
      const onward = goesAcross.mul(-2).add(1);
      const inList = fromEnd(at.sub(fade!.x).mul(onward), fade!.y).mul(fromEnd(fade!.z.sub(at).mul(onward), fade!.w));
      return vec4(shown.rgb, shown.a.mul(inClip).mul(inCorner).mul(inList).mul(this.strength));
    })();
    return material;
  }
}

const fadeField = ({ from, before, to, after, across }: UiFade): readonly number[] =>
  across ? [to, after, from, before] : [from, before, to, after];

type Vec2Node = Node<"vec2">;
type Vec4Node = Node<"vec4">;

const grown = (box: { x: number; y: number; width: number; height: number }, by: number) => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + by * 2,
  height: box.height + by * 2,
});

function instancesOf(data: Float32Array): InstancedBufferGeometry {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const buffer = new InstancedInterleavedBuffer(data, STRIDE);
  FIELDS.forEach((name, index) =>
    geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, FLOATS_PER_FIELD, index * FLOATS_PER_FIELD)),
  );
  geometry.instanceCount = 0;
  return geometry;
}

const isSameMark = (one: Float32Array, other: Float32Array, at: number): boolean => {
  for (let float = at; float < at + STRIDE; float += 1) if (one[float] !== other[float]) return false;
  return true;
};

const boundsOfMark = (data: Float32Array, at: number): UiBounds => {
  const left = data[at]!;
  const top = data[at + 1]!;
  return { left, top, right: left + data[at + 2]!, bottom: top + data[at + 3]! };
};

const tileStarts = (length: number): number[] =>
  Array.from({ length: Math.ceil(length / UI_SPRITE_MAX_PX) }, (_, index) => index * UI_SPRITE_MAX_PX);
