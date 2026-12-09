import { describe, expect, it, vi } from "vitest";

const holdsAfter = (ms: number) => {
  const start = performance.now();
  return () => performance.now() - start >= ms;
};

describe("a wait in a test", () => {
  it("keeps checking past vitest's own one second until its condition holds", async () => {
    const held = holdsAfter(1_500);

    await vi.waitFor(() => expect(held()).toBe(true));
  });

  it("keeps waiting until past vitest's own one second for a value", async () => {
    const held = holdsAfter(1_500);

    await expect(vi.waitUntil(() => held() && "held")).resolves.toBe("held");
  });
});
