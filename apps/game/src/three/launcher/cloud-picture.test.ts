import type { RenderTarget } from "three";
import { vec2 } from "three/tsl";
import type { NodeFrame } from "three/webgpu";
import { expect, it } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import { settleGraphics } from "@/three/render-profile";

import { drawClouds } from "./cloud-picture";

const COMPUTER = { look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false };

const pixelsPaintedOver = (frames: number): number => {
  let pixels = 0;
  let target: RenderTarget | null = null;
  const does: Record<string, (given: RenderTarget) => void> = {
    setRenderTarget: (next) => void (target = next),
    render: () => {
      if (!target) throw new Error("the clouds were painted onto the screen");
      pixels += target.scissorTest ? target.scissor.z * target.scissor.w : target.width * target.height;
    },
  };
  const renderer = new Proxy({}, { get: (_, name) => does[String(name)] ?? (() => null) });
  const picture = drawClouds((at) => at, vec2(0, 0)).shown as unknown as { updateBefore(frame: NodeFrame): void };
  for (let frame = 0; frame < frames; frame += 1) picture.updateBefore({ renderer } as unknown as NodeFrame);
  return pixels;
};

it("paints the clouds once for Low, and a strip of them each frame at the other qualities", () => {
  settleGraphics(COMPUTER);
  expect(pixelsPaintedOver(11)).toBe(4096 * 1024 + 10 * 64 * 1024);
  settleGraphics({ ...COMPUTER, isPhone: true, memoryGb: 2 });
  expect(pixelsPaintedOver(11)).toBe(4096 * 1024);
});
