import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { consumeDominantFrameWorkOwner, runWithFrameWorkOwner } from "./frame-work-owner";
import { ownRendererWork, type OwnedRenderer } from "./renderer-work-owners";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["performance"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const spend = (ms: number) => () => {
  vi.advanceTimersByTime(ms);
};

const ownedRenderer = () => {
  const renderer: OwnedRenderer = {
    backend: { createRenderPipeline: spend(30), createProgram: spend(30), updateTexture: spend(40), draw: spend(1) },
    debug: { onNodeBuilderCreated: null },
  };
  ownRendererWork(renderer);
  return renderer;
};

const call = (renderer: OwnedRenderer, name: string) => (renderer.backend[name] as () => void)();

const renderFrame = (work: () => void) => {
  consumeDominantFrameWorkOwner();
  runWithFrameWorkOwner("render:backend", work);
  return consumeDominantFrameWorkOwner()?.owner;
};

it("names a frame whose drawing was mostly a texture upload render:upload", () => {
  const renderer = ownedRenderer();
  const owner = renderFrame(() => {
    call(renderer, "updateTexture");
    call(renderer, "draw");
  });
  expect(owner).toBe("render:upload");
});

it("names a frame that built a shader or a pipeline render:compile", () => {
  const renderer = ownedRenderer();
  const builder = { build: spend(50) };
  renderer.debug.onNodeBuilderCreated!(builder);
  const built = renderFrame(() => {
    builder.build();
    call(renderer, "draw");
  });
  const piped = renderFrame(() => {
    call(renderer, "createRenderPipeline");
    call(renderer, "createProgram");
  });
  expect([built, piped]).toEqual(["render:compile", "render:compile"]);
});

it("leaves an ordinary frame to render:backend", () => {
  const renderer = ownedRenderer();
  expect(renderFrame(() => call(renderer, "draw"))).toBe("render:backend");
});
