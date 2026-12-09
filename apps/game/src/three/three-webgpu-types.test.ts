import type { WebGPURenderer } from "three/webgpu";
import { expectTypeOf, it } from "vitest";

// The type check (pnpm typecheck) fails these, not the test run: an `any` here would hide every renderer call from it.
it("keeps three's WebGPU renderer typed", () => {
  expectTypeOf<WebGPURenderer>().not.toBeAny();
});
