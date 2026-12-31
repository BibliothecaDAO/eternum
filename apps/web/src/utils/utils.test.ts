import { describe, expect, it } from "vitest";

import { shortenName } from "./utils";

describe("shortenName", () => {
  it.each([
    ["fourteen-char.stark", 19],
    ["thirteen-chr.stark", 18],
    ["sixteen-letters1.stark", 22],
  ])("shows %s whole", (name, length) => {
    expect(name).toHaveLength(length);
    expect(shortenName(name)).toBe(name);
  });

  it("ends a name past 22 characters with dots in place of the rest", () => {
    const name = "seventeen-letters.stark";
    expect(name).toHaveLength(23);
    expect(shortenName(name)).toBe("seventeen-letters.star...");
  });
});
