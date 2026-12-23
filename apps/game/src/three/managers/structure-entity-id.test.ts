import { describe, expect, it } from "vitest";

import { normalizeStructureEntityId } from "./structure-entity-id";

describe("normalizeStructureEntityId", () => {
  it("has no id for a missing one, and refuses a malformed one loudly instead of skipping it", () => {
    expect(normalizeStructureEntityId(undefined)).toBeUndefined();
    expect(() => normalizeStructureEntityId("not-a-number")).toThrow();
    expect(() => normalizeStructureEntityId("9007199254740993")).toThrow("cannot be represented");
  });
});
