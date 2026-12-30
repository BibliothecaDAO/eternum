import { LinearFilter, RenderTarget, RGFormat } from "three";
import type Node from "three/src/nodes/core/Node.js";
import { texture, uv, vec4 } from "three/tsl";
import { type NodeFrame, NodeMaterial, NodeUpdateType, QuadMesh, RendererUtils, TempNode } from "three/webgpu";

import { settledRenderProfile } from "@/three/render-profile";

const WIDTH = 4096;
const HEIGHT = 1024;
const STRIP = 64;

type Drawing = (at: Node<"vec2">) => Node<"vec2">;

class PictureNode extends TempNode<"vec4"> {
  private readonly target = new RenderTarget(WIDTH, HEIGHT, {
    format: RGFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  });
  private readonly paint = new NodeMaterial();
  private readonly quad = new QuadMesh(this.paint);
  private state: object | undefined;
  private drawnTo: number | null = null;

  constructor(
    draw: Drawing,
    private readonly at: Node<"vec2">,
  ) {
    super("vec4");
    this.updateBeforeType = NodeUpdateType.FRAME;
    this.paint.name = "Clouds";
    this.paint.outputNode = vec4(draw(uv()), 0, 1);
  }

  override setup() {
    return texture(this.target.texture, this.at);
  }

  override updateBefore({ renderer }: NodeFrame): undefined {
    if (!renderer) return;
    const { target } = this;
    const whole = this.drawnTo === null;
    if (!whole && !settledRenderProfile().cloudsDrift) return;
    const from = this.drawnTo ?? 0;
    this.state = RendererUtils.resetRendererState(renderer, this.state as never);
    target.scissorTest = !whole;
    target.scissor.set(from, 0, STRIP, HEIGHT);
    renderer.autoClear = whole;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
    RendererUtils.restoreRendererState(renderer, this.state as never);
    this.drawnTo = whole ? 0 : (from + STRIP) % WIDTH;
  }

  override dispose(): void {
    this.target.dispose();
    this.paint.dispose();
    super.dispose();
  }
}

export interface CloudPicture {
  shown: Node<"vec4">;
  dispose(): void;
}

export const drawClouds = (draw: Drawing, at: Node<"vec2">): CloudPicture => {
  const picture = new PictureNode(draw, at);
  return { shown: picture as unknown as Node<"vec4">, dispose: () => picture.dispose() };
};
