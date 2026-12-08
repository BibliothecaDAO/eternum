import { describe, expect, it } from "vitest";

import {
  formatSnapshotProposalReference,
  isMatchingProposalVote,
  normalizeProposalId,
} from "../../web/src/lib/snapshot/proposal-id";

describe("normalizeProposalId", () => {
  it("parses plain numeric ids and snapshot proposal references, and is null for anything else", () => {
    for (const [raw, id] of [
      ["123", 123],
      [456, 456],
      ["sn:space/987", 987],
      ["  sn:space/42  ", 42],
      ["", null],
      ["sn:space/not-a-number", null],
      [undefined, null],
    ] as const) {
      expect(normalizeProposalId(raw), String(raw)).toBe(id);
    }
  });
});

describe("isMatchingProposalVote", () => {
  it("matches proposal ids across numeric and reference formats", () => {
    expect(isMatchingProposalVote(77, "77")).toBe(true);
    expect(isMatchingProposalVote(77, "sn:space/77")).toBe(true);
    expect(isMatchingProposalVote("sn:space/88", 88)).toBe(true);
  });

  it("does not match when ids differ or are invalid", () => {
    expect(isMatchingProposalVote(77, "78")).toBe(false);
    expect(isMatchingProposalVote("sn:space/not-a-number", "78")).toBe(false);
  });
});

describe("formatSnapshotProposalReference", () => {
  it("formats a route id into snapshot proposal reference", () => {
    expect(formatSnapshotProposalReference("sn:space", "123")).toBe("sn:space/123");
  });

  it("normalizes full references and plain ids", () => {
    expect(formatSnapshotProposalReference("sn:space", "sn:space/123")).toBe("sn:space/123");
    expect(formatSnapshotProposalReference("sn:space", "  00123 ")).toBe("sn:space/123");
  });
});
