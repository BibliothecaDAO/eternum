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
  Fn,
  length,
  max,
  min,
  mix,
  positionGeometry,
  step,
  texture,
  uniform,
  varying,
  vec2,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { UI_ATLAS_PX, UiAtlas, type UiAtlasRenderer } from "./ui-atlas";
import type { UiColor, UiImage, UiPaint, UiRing, UiText } from "./ui-node";
import { fontOf, textWidth } from "./ui-type";
import type { UiClip, UiPainter } from "./ui-view";

export interface UiStageSize {
  width: number;
  height: number;
  ratio: number;
  sceneRatio: number;
  origin: readonly [left: number, top: number];
}

const FIELDS = ["uiRect", "uiSource", "uiFill", "uiFillTo", "uiBorder", "uiShape", "uiClip"] as const;
const FLOATS_PER_FIELD = 4;
const STRIDE = FIELDS.length * FLOATS_PER_FIELD;
const FIRST_CAPACITY = 1024;
const CLEAR: UiColor = [0, 0, 0, 0];
const KIND = { plate: 0, sprite: 1, ring: 2 } as const;

interface Mark {
  x: number;
  y: number;
  width: number;
  height: number;
  source?: readonly [number, number, number, number];
  fill: UiColor;
  fillTo?: UiColor;
  border?: UiColor;
  kind: (typeof KIND)[keyof typeof KIND];
  radius?: number;
  edge?: number;
  soft?: number;
}

export class UiCanvas implements UiPainter {
  readonly mesh: Mesh;
  private readonly size = uniform(new Vector2(1, 1));
  private readonly origin = uniform(new Vector2(0, 0));
  private readonly ratioNode = uniform(1);
  private readonly atlas: UiAtlas;
  private readonly pictures = new Map<string, HTMLImageElement>();
  private data = new Float32Array(FIRST_CAPACITY * STRIDE);
  private geometry = instancesOf(this.data);
  private count = 0;
  private ratio = 1;
  private full = false;

  constructor(
    renderer: UiAtlasRenderer,
    private readonly onPicture: () => void,
  ) {
    this.atlas = new UiAtlas(renderer);
    this.mesh = new Mesh(this.geometry, this.createMaterial());
    this.mesh.frustumCulled = false;
  }

  resize({ width, height, ratio, origin: [left, top] }: UiStageSize): void {
    if (ratio !== this.ratio) this.atlas.empty();
    this.ratio = ratio;
    this.ratioNode.value = ratio;
    this.size.value.set(width, height);
    this.origin.value.set(this.snap(left), this.snap(top));
  }

  paint(draw: (painter: UiPainter) => void): void {
    this.fill(draw);
    if (this.full) {
      this.atlas.empty();
      this.fill(draw);
    }
    this.atlas.flush();
    this.geometry.instanceCount = this.count;
    this.markWritten();
  }

  plate(x: number, y: number, width: number, height: number, paint: UiPaint, clip: UiClip): void {
    const { fill = CLEAR, fillTo = fill, border = CLEAR, borderWidth = 0, radius = 0, shadow } = paint;
    const box = this.snapped(x, y, width, height);
    const round = Math.min(radius, width / 2, height / 2);
    if (shadow)
      this.write(
        {
          ...grown(box, shadow),
          y: box.y - shadow / 2,
          fill: [0, 0, 0, 0.45],
          kind: KIND.plate,
          radius: round + shadow / 2,
          soft: shadow,
        },
        clip,
      );
    this.write({ ...box, fill, fillTo, border, kind: KIND.plate, radius: round, edge: borderWidth }, clip);
  }

  ring(x: number, y: number, ring: UiRing, clip: UiClip): void {
    const box = this.snapped(x, y, ring.width, ring.height);
    this.write(
      { ...box, fill: ring.color, fillTo: ring.track, kind: KIND.ring, edge: ring.thickness, soft: ring.share },
      clip,
    );
  }

  line(x: number, y: number, line: string, node: UiText, clip: UiClip): void {
    const { style } = node;
    const font = fontOf(style, this.ratio);
    const width = Math.ceil(textWidth(line, style) * this.ratio) + 4;
    const height = Math.ceil(style.line * this.ratio);
    this.sprite(`${font}|${line}`, x - 2 / this.ratio, y, width, height, node.color, clip, (pen) => {
      pen.font = font;
      pen.fillStyle = "#ffffff";
      pen.textBaseline = "alphabetic";
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText(line);
      pen.fillText(line, 2, Math.round((height - up - down) / 2 + up));
    });
  }

  image(x: number, y: number, node: UiImage, clip: UiClip): void {
    const picture = this.picture(node.url);
    if (!picture) return;
    const width = Math.round(node.width * this.ratio);
    const height = Math.round(node.height * this.ratio);
    const radius = Math.min(node.radius ?? 0, node.width / 2) * this.ratio;
    const tint: UiColor = [1, 1, 1, node.opacity ?? 1];
    this.sprite(`${node.url}|${width}|${height}|${radius}`, x, y, width, height, tint, clip, (pen) =>
      drawCovering(pen, picture, width, height, radius),
    );
  }

  dispose(): void {
    this.atlas.dispose();
    this.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
  }

  private fill(draw: (painter: UiPainter) => void): void {
    this.count = 0;
    this.full = false;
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
    if (known) return known.complete && known.naturalWidth > 0 ? known : null;
    const picture = new Image();
    picture.decoding = "async";
    picture.addEventListener("load", this.onPicture, { once: true });
    picture.src = url;
    this.pictures.set(url, picture);
    return null;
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
  ): void {
    const sprite = this.atlas.sprite(key, width, height, draw);
    if (!sprite) {
      this.full = true;
      return;
    }
    const box = { x: this.snap(x), y: this.snap(y), width: width / this.ratio, height: height / this.ratio };
    const source = [sprite.left, sprite.top, sprite.width, sprite.height].map((value) => value / UI_ATLAS_PX);
    this.write({ ...box, source: source as [number, number, number, number], fill: tint, kind: KIND.sprite }, clip);
  }

  private snap(value: number): number {
    return Math.round(value * this.ratio) / this.ratio;
  }

  private snapped(x: number, y: number, width: number, height: number) {
    const left = this.snap(x);
    const top = this.snap(y);
    return { x: left, y: top, width: this.snap(x + width) - left, height: this.snap(y + height) - top };
  }

  private write(mark: Mark, clip: UiClip): void {
    if ((this.count + 1) * STRIDE > this.data.length) this.grow();
    const { x, y, width, height, source = CLEAR, fill, fillTo = fill, border = CLEAR } = mark;
    const shape = [mark.kind, mark.radius ?? 0, mark.edge ?? 0, mark.soft ?? 0];
    const fields = [
      [x, y, width, height],
      source,
      fill,
      fillTo,
      border,
      shape,
      [clip.left, clip.top, clip.right, clip.bottom],
    ];
    fields.forEach((field, index) => this.data.set(field, this.count * STRIDE + index * FLOATS_PER_FIELD));
    this.count += 1;
  }

  private grow(): void {
    const larger = new Float32Array(this.data.length * 2);
    larger.set(this.data);
    this.data = larger;
    this.geometry.dispose();
    this.geometry = instancesOf(larger);
    this.mesh.geometry = this.geometry;
  }

  private createMaterial(): MeshBasicNodeMaterial {
    const field = (name: (typeof FIELDS)[number]) => attribute<"vec4">(name, "vec4");
    const rect = field("uiRect");
    const corner = positionGeometry.xy;
    const point = varying(rect.xy.add(corner.mul(rect.zw)), "uiPoint");
    const local = varying(corner.sub(0.5).mul(rect.zw), "uiLocal");
    const half = varying(rect.zw.mul(0.5), "uiHalf");
    const across = varying(corner, "uiAcross");
    const [source, fill, fillTo, border, shape, clip] = FIELDS.slice(1).map((name) =>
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
      const edge = shape!.z;
      const soft = shape!.w;
      const corners = local.abs().sub(half.sub(radius));
      const outside = length(max(corners, vec2(0)))
        .add(min(max(corners.x, corners.y), 0))
        .sub(radius);
      const crisp = clamp(float(0.5).sub(outside.mul(this.ratioNode)), 0, 1);
      const shade = clamp(outside.negate().div(max(soft, 0.001)), 0, 1);
      const covered = mix(crisp, shade.mul(shade), step(0.001, soft).mul(step(kind, 0.5)));
      const inner = clamp(outside.add(edge).mul(this.ratioNode).add(0.5), 0, 1).mul(step(0.001, edge));
      const face = mix(fill!, fillTo!, across.y);
      const edged = mix(face, vec4(mix(face.rgb, border!.rgb, border!.a), max(face.a, border!.a)), inner);
      const plate = vec4(edged.rgb, edged.a.mul(covered));

      const far = length(local);
      const band = clamp(half.x.sub(far).mul(this.ratioNode).add(0.5), 0, 1).mul(
        clamp(far.sub(half.x.sub(edge)).mul(this.ratioNode).add(0.5), 0, 1),
      );
      const turn = local.x
        .atan(local.y.negate())
        .div(Math.PI * 2)
        .fract();
      const arc = mix(fillTo!, fill!, step(turn, soft).mul(step(0.0001, soft)));
      const ring = vec4(arc.rgb, arc.a.mul(band));

      const seen = texture(this.atlas.texture, source!.xy.add(across.mul(source!.zw)));
      const sprite = seen.mul(fill!);

      const shown = mix(mix(plate, sprite, step(0.5, kind)), ring, step(1.5, kind));
      const inClip = step(clip!.x, point.x)
        .mul(step(clip!.y, point.y))
        .mul(step(point.x, clip!.z))
        .mul(step(point.y, clip!.w));
      return vec4(shown.rgb, shown.a.mul(inClip));
    })();
    return material;
  }
}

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

function drawCovering(
  pen: CanvasRenderingContext2D,
  picture: HTMLImageElement,
  width: number,
  height: number,
  radius: number,
): void {
  if (radius > 0) {
    pen.beginPath();
    pen.roundRect(0, 0, width, height, radius);
    pen.clip();
  }
  const scale = (radius > 0 ? Math.max : Math.min)(width / picture.naturalWidth, height / picture.naturalHeight);
  const drawnWidth = picture.naturalWidth * scale;
  const drawnHeight = picture.naturalHeight * scale;
  pen.imageSmoothingQuality = "high";
  pen.drawImage(picture, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight);
}
