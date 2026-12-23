import {
  ACESFilmicToneMapping,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  UnsignedByteType,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import { clamp, positionGeometry, renderOutput, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type TextureNode } from "three/webgpu";

export interface TravelLook {
  mist: number;
  still: number;
  darkness: number;
  words: number;
  wordsStay: boolean;
  drift: number;
}

const WIDE = 128;
const TALL_PER_WIDE = 3;
const SPOTS = [
  [3, 1],
  [6, 0.55],
  [12, 0.3],
  [24, 0.14],
] as const;
const DRIFT = 60;
const DARKENED = 0.45;

const smooth = (share: number): number => share * share * (3 - 2 * share);

const seededRandom = (seed: number) => () => {
  seed = (seed * 1_664_525 + 1_013_904_223) >>> 0;
  return seed / 2 ** 32;
};

export function mistNoise(): Uint8Array<ArrayBuffer> {
  const random = seededRandom(7);
  const tall = WIDE * TALL_PER_WIDE;
  const sums = new Float32Array(WIDE * tall);
  for (const [across, weight] of SPOTS) {
    const down = across * TALL_PER_WIDE;
    const spots = Float32Array.from({ length: across * down }, random);
    const spot = (column: number, line: number) => spots[(line % down) * across + (column % across)]!;
    for (let y = 0; y < tall; y += 1) {
      const line = Math.floor((y / tall) * down);
      const below = smooth((y / tall) * down - line);
      for (let x = 0; x < WIDE; x += 1) {
        const column = Math.floor((x / WIDE) * across);
        const beside = smooth((x / WIDE) * across - column);
        const upper = spot(column, line) * (1 - beside) + spot(column + 1, line) * beside;
        const lower = spot(column, line + 1) * (1 - beside) + spot(column + 1, line + 1) * beside;
        sums[y * WIDE + x]! += (upper * (1 - below) + lower * below) * weight;
      }
    }
  }
  const least = sums.reduce((one, other) => Math.min(one, other));
  const most = sums.reduce((one, other) => Math.max(one, other));
  return Uint8Array.from(sums, (sum) => Math.round(((sum - least) / (most - least)) * 255));
}

const mistPicture = (): DataTexture => {
  const picture = new DataTexture(mistNoise(), WIDE, WIDE * TALL_PER_WIDE, RedFormat, UnsignedByteType);
  picture.wrapS = RepeatWrapping;
  picture.wrapT = RepeatWrapping;
  picture.minFilter = LinearFilter;
  picture.magFilter = LinearFilter;
  picture.needsUpdate = true;
  return picture;
};

const across = positionGeometry.xy.mul(vec2(0.5, -0.5)).add(0.5);

export const presented = (picture: Texture): TextureNode => texture(picture, across);
export const asShown = (seen: TextureNode): Node<"vec4"> =>
  renderOutput(vec4(seen.rgb, 1), ACESFilmicToneMapping, SRGBColorSpace);

const overScreen = (color: Node<"vec4">, order: number): Mesh<PlaneGeometry, MeshBasicNodeMaterial> => {
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.colorNode = color;
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return mesh;
};

export class UiTravel {
  readonly mist: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly still: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  private readonly picture = mistPicture();
  private readonly share = uniform(0);
  private readonly slid = uniform(0);
  private readonly tallness = uniform(1);
  private readonly stillShare = uniform(0);
  private readonly light = uniform(1);
  private readonly seen: TextureNode;

  constructor(frozen: Texture) {
    this.seen = presented(frozen);
    this.mist = overScreen(this.mistColor(), -0.5);
    this.still = overScreen(vec4(asShown(this.seen).rgb.mul(this.light), this.stillShare), -0.6);
  }

  resize({ width, height }: { width: number; height: number }): void {
    this.tallness.value = height / width / TALL_PER_WIDE;
  }

  freeze(frozen: Texture): void {
    this.seen.value = frozen;
  }

  show({ mist, still, darkness, drift }: TravelLook, width: number): void {
    this.mist.visible = mist > 0;
    this.still.visible = still > 0;
    this.share.value = mist;
    this.slid.value = ((drift * DRIFT) / width) % 1;
    this.stillShare.value = still;
    this.light.value = 1 - DARKENED * darkness;
  }

  dispose(): void {
    for (const { geometry, material } of [this.mist, this.still]) {
      geometry.dispose();
      material.dispose();
    }
    this.picture.dispose();
  }

  private mistColor(): Node<"vec4"> {
    const cloud = texture(this.picture, vec2(across.x.sub(this.slid), across.y.mul(this.tallness))).r;
    const inwards = positionGeometry.x.abs().oneMinus();
    const reach = this.share.mul(2.5).sub(inwards.mul(0.75)).sub(cloud.mul(0.75));
    const covered = smoothstep(0, 1, clamp(reach, 0, 1));
    return vec4(vec3(0.36, 0.29, 0.4).mul(cloud.mul(0.6).add(0.62)), covered);
  }
}
