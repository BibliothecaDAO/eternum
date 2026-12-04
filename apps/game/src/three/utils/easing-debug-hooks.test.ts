import { describe, expect, it } from "vitest";

import { installEasingDebugHooks } from "./easing";

describe("installEasingDebugHooks", () => {
  it("installs easing debug hooks in DEV mode, and none outside it", () => {
    const target: Record<string, unknown> = {};
    const outside: Record<string, unknown> = {};

    installEasingDebugHooks({ target, isDev: true });
    installEasingDebugHooks({ target: outside, isDev: false });

    expect(target.testEasing).toBeTypeOf("function");
    expect(target.listEasingTypes).toBeTypeOf("function");
    expect(outside).toEqual({});
  });
});
