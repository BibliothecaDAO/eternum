import { describe, expect, it } from "vitest";
import { hasGameEnded } from "./game-lifecycle";

describe("game lifecycle", () => {
  it("closes at the exact end time without a status transaction, keeps untimed games open and honors explicit closure", () => {
    for (const [status, endAt, now, ended] of [
      ["Live", 100, 99, false],
      ["Live", 100, 100, true],
      ["Registration", 100, 101, true],
      ["Live", 0, 100, false],
      ["Ended", 0, 100, true],
      ["Settled", 200, 100, true],
    ] as const) {
      expect(hasGameEnded(status, endAt, now), `${status} ${endAt} ${now}`).toBe(ended);
    }
  });
  it("rejects missing or malformed end clocks", () => {
    expect(() => hasGameEnded("Live", NaN, 100)).toThrow("GameRegistry.end_at");
    expect(() => hasGameEnded("Live", -1, 100)).toThrow("GameRegistry.end_at");
  });
});
