import { describe, expect, it } from "vitest";

import { installArmyModelDebugHooks } from "./army-model-debug-hooks";

describe("installArmyModelDebugHooks", () => {
  it("installs army-model debug hooks in DEV mode, and none outside it", () => {
    const target: Record<string, unknown> = {};
    const outside: Record<string, unknown> = {};

    installArmyModelDebugHooks({ target, isDev: true });
    installArmyModelDebugHooks({ target: outside, isDev: false });

    expect(target.setArmyEasing).toBeTypeOf("function");
    expect(target.setTierEasing).toBeTypeOf("function");
    expect(outside).toEqual({});
  });
});
