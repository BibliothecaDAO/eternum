import { afterEach, describe, expect, it, vi } from "vitest";
import { canDraw3d } from "./renderer-backend";

describe("canDraw3d", () => {
  afterEach(() => vi.unstubAllGlobals());

  const browserGives = (getContext: (kind: string) => unknown) =>
    vi.stubGlobal("document", { createElement: () => ({ getContext }) });

  it("answers yes when the browser gives a WebGL2 context, and gives that context back", () => {
    const loseContext = vi.fn();
    const getExtension = vi.fn(() => ({ loseContext }));
    const getContext = vi.fn((_kind: string) => ({ getExtension }));
    browserGives(getContext);

    expect(canDraw3d()).toBe(true);
    expect(getContext).toHaveBeenCalledWith("webgl2");
    expect(getExtension).toHaveBeenCalledWith("WEBGL_lose_context");
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it("answers no when the browser gives no WebGL2 context or refuses to make one", () => {
    browserGives(() => null);
    expect(canDraw3d()).toBe(false);

    browserGives(() => {
      throw new Error("blocked");
    });
    expect(canDraw3d()).toBe(false);
  });
});
