import { describe, expect, it } from "vitest";

import { nameRuleViolation } from "./account-rules";

describe("nameRuleViolation", () => {
  it("accepts names within the rules and names the rule any other breaks", () => {
    const length = "3 to 20 characters";
    const characters = "letters, numbers, spaces, - or _; no leading or trailing space";
    for (const [name, violation] of [
      ["Redbeard", null],
      ["1337 W1Z4RD", null],
      ["a-b", null],
      ["Lord_of_Wheat", null],
      ["abc", null],
      ["ab", length],
      ["a".repeat(21), length],
      [" Redbeard", characters],
      ["Redbeard ", characters],
      ["Red@beard", characters],
      ["Réalm", characters],
      ["0x" + "a".repeat(40), length],
    ] as const) {
      expect(nameRuleViolation(name), name).toBe(violation);
    }
  });
});

it("uses one slot-name grammar for registration and lobby rooms", async () => {
  const { BLITZ_SLOT_NAME_PATTERN } = await import("./account-rules");
  for (const value of ["a", "noon-1", "a".repeat(24)]) expect(BLITZ_SLOT_NAME_PATTERN.test(value)).toBe(true);
  for (const value of ["", "-noon", "NOON", "noon:other", "a".repeat(25)])
    expect(BLITZ_SLOT_NAME_PATTERN.test(value)).toBe(false);
});
