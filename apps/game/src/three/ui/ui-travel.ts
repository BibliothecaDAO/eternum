import {
  ACESFilmicToneMapping,
  LinearFilter,
  Mesh,
  NoBlending,
  PlaneGeometry,
  RenderTarget,
  SRGBColorSpace,
  type Texture,
  Vector2,
} from "three";
import type Node from "three/src/nodes/core/Node.js";
import { clamp, max, positionGeometry, renderOutput, smoothstep, texture, uniform, vec2, vec3, vec4 } from "three/tsl";
import { MeshBasicNodeMaterial, type TextureNode } from "three/webgpu";

import { cloudAt, cloudBody, cloudShade } from "@/three/thick-cloud";

export interface TravelLook {
  mist: number;
  fade: number;
  words: number;
  wordsStay: boolean;
  drift: number;
  leftBehind: number;
}

const STARTS_AT = 9;
const DRAWN_SHARE = 0.5;
const CLOUD_SIZE = { tall: 2, wide: 2.2 } as const;
const LIGHT = { raised: 0.85, warmth: 0.22, heart: { narrow: 5.5, strength: 0.2 } } as const;

const across = positionGeometry.xy.mul(vec2(0.5, -0.5)).add(0.5);

export const presented = (picture: Texture): TextureNode => texture(picture, across);
export const asShown = (seen: TextureNode): Node<"vec4"> =>
  renderOutput(vec4(seen.rgb, 1), ACESFilmicToneMapping, SRGBColorSpace);

const wholeScreen = (color: Node<"vec4">): Mesh<PlaneGeometry, MeshBasicNodeMaterial> => {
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
  return mesh;
};

export class UiTravel {
  readonly mist: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly picture = new RenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
  readonly leftBehind: Mesh<PlaneGeometry, MeshBasicNodeMaterial>;
  readonly pictureLeft = new RenderTarget(1, 1, {
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });
  private readonly shareLeft = uniform(0);
  private readonly share = uniform(0);
  private readonly fade = uniform(0);
  private readonly seconds = uniform(STARTS_AT);
  private readonly reach = uniform(new Vector2(0.5, 0.5));
  private readonly cloudSize = uniform(1);
  private drawnCloud: Mesh<PlaneGeometry, MeshBasicNodeMaterial> | null = null;
  private drawnAt: number | null = null;

  constructor() {
    this.mist = wholeScreen(this.mistColor());
    this.mist.renderOrder = -0.5;
    this.mist.visible = false;
    this.leftBehind = wholeScreen(vec4(presented(this.pictureLeft.texture).rgb, this.shareLeft));
    this.leftBehind.renderOrder = -0.75;
    this.leftBehind.visible = false;
  }

  get cloud(): Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
    return (this.drawnCloud ??= this.drawCloud());
  }

  resize({ width, height }: { width: number; height: number }): void {
    this.picture.setSize(Math.max(1, Math.round(width * DRAWN_SHARE)), Math.max(1, Math.round(height * DRAWN_SHARE)));
    this.reach.value.set(width, height).divideScalar(2 * Math.min(width, height));
    this.cloudSize.value = width < height ? CLOUD_SIZE.tall : CLOUD_SIZE.wide;
    this.drawnAt = null;
  }

  show({ mist, fade, drift, leftBehind }: TravelLook, draw: (cloud: Mesh, picture: RenderTarget) => void): void {
    if (this.leftBehind.visible && leftBehind === 0) this.pictureLeft.dispose();
    this.leftBehind.visible = leftBehind > 0;
    this.shareLeft.value = leftBehind;
    this.mist.visible = mist > 0 || fade > 0;
    this.share.value = mist;
    this.fade.value = fade;
    this.seconds.value = STARTS_AT + drift;
    if (!this.mist.visible || this.drawnAt === drift) return;
    this.drawnAt = drift;
    draw(this.cloud, this.picture);
  }

  dispose(): void {
    for (const drawn of [this.mist, this.leftBehind, this.drawnCloud]) {
      drawn?.geometry.dispose();
      drawn?.material.dispose();
    }
    this.picture.dispose();
    this.pictureLeft.dispose();
  }

  private mistColor(): Node<"vec4"> {
    const cloud = presented(this.picture.texture);
    const inwards = positionGeometry.x.abs().oneMinus();
    const reach = this.share.mul(2.5).sub(inwards.mul(0.75)).sub(cloud.a.mul(0.75));
    return vec4(cloud.rgb, max(smoothstep(0, 1, clamp(reach, 0, 1)), this.fade));
  }

  private drawCloud(): Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
    const at = positionGeometry.xy.mul(this.reach).add(vec2(0, 0.02));
    const cloud = cloudAt(at.mul(this.cloudSize).add(vec2(3.1, 2)), this.seconds);
    const { shade } = cloudShade(at, cloud, LIGHT);
    const darkened = shade.mul(smoothstep(0.45, 1.25, at.length()).mul(0.3).oneMinus());
    const drawn = wholeScreen(vec4(vec3(darkened), cloudBody(cloud)));
    drawn.material.blending = NoBlending;
    return drawn;
  }
}
