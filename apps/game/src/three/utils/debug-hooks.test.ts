import { describe, expect, it } from "vitest";

import { registerDebugHook } from "./debug-hooks";

describe("debug-hooks registry", () => {
  it("registers hooks in DEV mode", () => {
    const target: Record<string, unknown> = {};
    const hook = () => "ok";

    const installed = registerDebugHook("testHook", hook, { target, isDev: true });

    expect(installed).toBe(true);
    expect(target.testHook).toBe(hook);
  });

  it("does not register hooks outside DEV mode", () => {
    const target: Record<string, unknown> = {};
    const hook = () => "ok";

    const installed = registerDebugHook("testHook", hook, { target, isDev: false });

    expect(installed).toBe(false);
    expect(target.testHook).toBeUndefined();
  });
});
