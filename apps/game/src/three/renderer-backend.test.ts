import { afterEach, describe, expect, it, vi } from "vitest";
import { canDraw3d, createRendererBackendCapabilities } from "./renderer-backend";

describe("createRendererBackendCapabilities", () => {
  it("defaults every declared capability to false", () => {
    expect(createRendererBackendCapabilities()).toEqual({
      supportsBloom: false,
      supportsChromaticAberration: false,
      supportsColorGrade: false,
      supportsEnvironmentIbl: false,
      supportsToneMappingControl: false,
      supportsVignette: false,
      supportsWideLines: false,
    });
  });

  it("merges explicit capability truth over the conservative defaults", () => {
    expect(
      createRendererBackendCapabilities({
        supportsColorGrade: true,
        supportsEnvironmentIbl: true,
        supportsToneMappingControl: true,
      }),
    ).toEqual({
      supportsBloom: false,
      supportsChromaticAberration: false,
      supportsColorGrade: true,
      supportsEnvironmentIbl: true,
      supportsToneMappingControl: true,
      supportsVignette: false,
      supportsWideLines: false,
    });
  });
});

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
